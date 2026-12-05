package com.kinguard.agent

import android.content.Context
import android.os.Build
import com.kinguard.agent.data.AgentPrefs
import com.kinguard.agent.data.FileEventStore
import com.kinguard.agent.data.StateRepository
import com.kinguard.agent.data.TokenVault
import com.kinguard.agent.enforce.Enforcer
import com.kinguard.agent.enforce.SystemApps
import com.kinguard.agent.flavor.FlavorServices
import com.kinguard.agent.net.AgentSocket
import com.kinguard.agent.net.ApiClient
import com.kinguard.agent.net.EventUploader
import com.kinguard.core.command.CommandProcessor
import com.kinguard.core.dns.DnsFilterEngine
import com.kinguard.core.model.Platform
import com.kinguard.core.policy.EngineConfig
import com.kinguard.core.policy.PolicyEngine
import com.kinguard.core.queue.EventQueue
import com.kinguard.core.util.TimeSource
import com.kinguard.core.tamper.TamperMonitor
import com.kinguard.core.web.VisitReporter
import com.kinguard.core.web.WebFilter
import com.kinguard.core.web.WebFilterConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import java.io.File
import java.util.concurrent.TimeUnit

/** Manual dependency container (small app; no DI framework needed). */
class AppGraph(val context: Context) {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    /** Amazon devices report "fire" even if someone sideloads the gms build. */
    val platform: Platform =
        if (BuildConfig.PLATFORM == "fire" || Build.MANUFACTURER.equals("Amazon", ignoreCase = true)) Platform.FIRE
        else Platform.ANDROID

    val prefs = AgentPrefs(context)
    val vault = TokenVault(context)
    val stateRepo = StateRepository(context)
    val clock = TrustedTime(context, stateRepo)

    val http: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .pingInterval(Config.WS_PING.seconds, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    val api = ApiClient(http, BuildConfig.API_BASE_URL, vault) { serverMillis -> agent.onServerTime(serverMillis) }

    val queue = EventQueue(FileEventStore(File(context.filesDir, "events.json")), TimeSource { clock.now() })

    val systemApps = SystemApps(context)

    val engine = PolicyEngine(
        EngineConfig(
            platform = platform,
            alwaysAllowedApps = systemApps.alwaysAllowed(),
            uncountedApps = systemApps.uncounted(),
            wildcardExemptApps = systemApps.wildcardExempt(),
        ),
    )

    // Category lookup: pluggable. Reads assets/categories.kgcb if the build packed one
    // (tools/build_categories.py, UT1 lists); otherwise no categories.
    val categories = AssetCategoryLookup(context, scope)
    val webFilter = WebFilter(
        categories,
        WebFilterConfig(alwaysAllowDomains = WebFilterConfig().alwaysAllowDomains + BuildConfig.API_BASE_URL.toHttpUrl().host),
    )
    val dnsEngine = DnsFilterEngine(webFilter)
    val visitReporter = VisitReporter()
    val processor = CommandProcessor()
    val tamperMonitor = TamperMonitor(
        locationRequired = { stateRepo.state.value.policy?.location?.enabled == true },
        vpnRequired = { true },
    )

    val flavor = FlavorServices(context)
    val enforcer = Enforcer(this)
    val uploader = EventUploader(this)
    val socket = AgentSocket(this)
    val agent = Agent(this)
}
