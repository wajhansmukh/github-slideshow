package com.kinguard.agent.vpn

import com.kinguard.agent.systemService
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.VpnService
import android.os.ParcelFileDescriptor
import android.util.Log
import com.kinguard.agent.Config
import com.kinguard.agent.KinGuardApp
import com.kinguard.agent.R
import com.kinguard.agent.ui.MainActivity
import com.kinguard.core.dns.DnsFilterEngine
import com.kinguard.core.dns.DnsMessage
import com.kinguard.core.dns.Ipv4Udp
import com.kinguard.core.model.EventData
import com.kinguard.core.model.TamperKind
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.util.concurrent.Executors
import kotlin.random.Random

/**
 * Local, DNS-only VpnService.
 *
 * Not a tunnel: only the virtual DNS address (and well-known public resolver IPs) are routed
 * into the TUN, so all other traffic uses the normal network untouched and nothing leaves the
 * device through us. Each DNS query is decided by core [DnsFilterEngine]; allowed queries are
 * forwarded unchanged to the real resolver over a socket protected from the VPN.
 *
 * Play VpnService policy: VPN is core functionality (parental web filtering), disclosed in-app
 * before consent, does not collect browsing data beyond the disclosed domain names, does not
 * redirect traffic or inject ads.
 */
class DnsVpnService : VpnService() {
    private var tun: ParcelFileDescriptor? = null
    private var reader: Thread? = null
    private val pool = Executors.newFixedThreadPool(4)

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> { shutdown(); stopSelf(); return START_NOT_STICKY }
            else -> if (tun == null) establish()
        }
        return START_STICKY
    }

    private fun establish() {
        if (prepare(this) != null) {
            // Consent missing (revoked or another VPN app took the slot). Reported via ProtectionChecker.
            stopSelf()
            return
        }
        val builder = Builder()
            .setSession(getString(R.string.vpn_session))
            .addAddress(Config.VPN_ADDR, 32)
            .addRoute(Config.DNS_ADDR, 32)
            .addDnsServer(Config.DNS_ADDR)
            .setBlocking(true)
            .setConfigureIntent(
                PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE),
            )
        Config.HIJACKED_DNS_IPS.forEach { builder.addRoute(it, 32) }
        if (android.os.Build.VERSION.SDK_INT >= 29) builder.setMetered(false)
        tun = runCatching { builder.establish() }.getOrNull()
        val fd = tun ?: run { stopSelf(); return }
        running = true
        reader = Thread({ readLoop(fd) }, "dns-vpn").apply { start() }
    }

    private fun readLoop(fd: ParcelFileDescriptor) {
        val input = FileInputStream(fd.fileDescriptor)
        val output = FileOutputStream(fd.fileDescriptor)
        val buf = ByteArray(32_767)
        try {
            while (!Thread.currentThread().isInterrupted) {
                val n = input.read(buf)
                if (n <= 0) continue
                val dg = Ipv4Udp.parse(buf, n) ?: continue // TCP (e.g. DoH/DoT to resolver IPs) is dropped
                if (dg.dstPort != 53) continue
                val payload = buf.copyOfRange(dg.payloadOffset, dg.payloadOffset + dg.payloadLength)
                pool.execute { handle(dg, payload, output) }
            }
        } catch (e: Exception) {
            Log.i(TAG, "reader stopped: ${e.message}")
        }
    }

    private fun handle(dg: Ipv4Udp.Datagram, payload: ByteArray, output: FileOutputStream) {
        val g = KinGuardApp.graph
        val now = g.clock.now()
        val state = g.stateRepo.state.value
        val action = g.dnsEngine.onQuery(payload, state.policy?.web, g.processor.grantedSites(state, now))
        val response: ByteArray = when (action) {
            is DnsFilterEngine.Action.Forward -> forward(payload) ?: action.question?.let(DnsMessage::servFail) ?: return
            is DnsFilterEngine.Action.Respond -> action.response
            is DnsFilterEngine.Action.ResolveRewrite -> {
                val q2 = DnsMessage.buildQuery(Random.nextInt(0, 0xFFFF), action.target, action.question.qtype)
                val addrs = forward(q2)?.let { DnsMessage.parseAddresses(it) } ?: emptyList()
                if (addrs.isEmpty()) DnsMessage.servFail(action.question)
                else DnsMessage.rewriteResponse(action.question, action.target, addrs)
            }
        }
        synchronized(output) { runCatching { output.write(Ipv4Udp.buildReply(dg, response)) } }

        val q = action.question
        val d = action.decision
        if (q != null && d != null && (q.qtype == DnsMessage.TYPE_A || q.qtype == DnsMessage.TYPE_AAAA)) {
            g.visitReporter.onLookup(q.name.lowercase().trimEnd('.'), d, now)?.let { g.agent.emit(it) }
        }
    }

    /** Sends to the underlying network's resolver on a protect()ed socket (bypasses this VPN). */
    private fun forward(query: ByteArray): ByteArray? {
        for (server in upstreamServers()) {
            try {
                DatagramSocket().use { s ->
                    protect(s)
                    s.soTimeout = 2_500
                    s.send(DatagramPacket(query, query.size, server, 53))
                    val buf = ByteArray(4096)
                    val p = DatagramPacket(buf, buf.size)
                    s.receive(p)
                    return buf.copyOf(p.length)
                }
            } catch (e: Exception) {
                Log.d(TAG, "upstream $server failed: ${e.message}")
            }
        }
        return null
    }

    private fun upstreamServers(): List<InetAddress> {
        val cm = systemService<ConnectivityManager>()
        @Suppress("DEPRECATION")
        val fromNetworks = cm.allNetworks
            .filter { n -> cm.getNetworkCapabilities(n)?.let { !it.hasTransport(NetworkCapabilities.TRANSPORT_VPN) && it.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) } == true }
            .flatMap { cm.getLinkProperties(it)?.dnsServers.orEmpty() }
            .filter { it.hostAddress != Config.DNS_ADDR }
        return (fromNetworks + InetAddress.getByName(Config.FALLBACK_UPSTREAM_DNS)).distinct()
    }

    override fun onRevoke() {
        // User turned the VPN off or another VPN app replaced us.
        val g = KinGuardApp.graph
        g.agent.emit(EventData.Tamper(TamperKind.PERMISSION_REVOKED, "vpn_filter_stopped"))
        shutdown()
        super.onRevoke()
    }

    override fun onDestroy() {
        shutdown()
        pool.shutdownNow()
        super.onDestroy()
    }

    private fun shutdown() {
        running = false
        reader?.interrupt()
        reader = null
        runCatching { tun?.close() }
        tun = null
    }

    companion object {
        private const val TAG = "DnsVpn"
        private const val ACTION_STOP = "com.kinguard.agent.vpn.STOP"

        @Volatile var running = false
            private set

        /** Starts the filter if the user (or Device Owner always-on) has granted VPN consent. */
        fun start(ctx: Context) {
            if (prepare(ctx) != null) return
            runCatching { ctx.startService(Intent(ctx, DnsVpnService::class.java)) }
                .onFailure { Log.w(TAG, "cannot start VPN now", it) }
        }

        /** Policy changed: the VPN reads policy per query, so just make sure it is running. */
        fun refresh(ctx: Context) = start(ctx)

        fun stop(ctx: Context) {
            runCatching { ctx.startService(Intent(ctx, DnsVpnService::class.java).setAction(ACTION_STOP)) }
        }
    }
}
