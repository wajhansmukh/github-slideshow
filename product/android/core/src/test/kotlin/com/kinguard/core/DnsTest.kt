package com.kinguard.core

import com.kinguard.core.dns.DnsFilterEngine
import com.kinguard.core.dns.DnsMessage
import com.kinguard.core.dns.Ipv4Udp
import com.kinguard.core.model.WebPolicy
import com.kinguard.core.web.WebFilter
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull

class DnsTest {
    @Test fun `query round trip`() {
        val q = DnsMessage.buildQuery(0x1234, "www.Example.com", DnsMessage.TYPE_A)
        val parsed = assertNotNull(DnsMessage.parseQuery(q))
        assertEquals(0x1234, parsed.id)
        assertEquals("www.Example.com", parsed.name)
        assertEquals(DnsMessage.TYPE_A, parsed.qtype)
    }

    @Test fun `rejects responses, truncated and multi-question messages`() {
        val q = DnsMessage.buildQuery(1, "a.com", DnsMessage.TYPE_A)
        assertNull(DnsMessage.parseQuery(q.copyOf(10)))
        assertNull(DnsMessage.parseQuery(q.copyOf(q.size - 2)))
        val resp = q.copyOf().also { it[2] = (it[2].toInt() or 0x80).toByte() }
        assertNull(DnsMessage.parseQuery(resp))
        val two = q.copyOf().also { it[5] = 2 }
        assertNull(DnsMessage.parseQuery(two))
    }

    @Test fun `compression pointer loops are rejected`() {
        val msg = ByteArray(14).also { it[5] = 1; it[12] = 0xC0.toByte(); it[13] = 12 }
        assertNull(DnsMessage.parseQuery(msg))
    }

    @Test fun `blocked responses`() {
        val q = DnsMessage.parseQuery(DnsMessage.buildQuery(7, "bad.com", DnsMessage.TYPE_A))!!
        val r = DnsMessage.blockedResponse(q)
        assertEquals(7, r.u16(0))
        assertEquals(0x8180, r.u16(2), "QR|RD|RA, NOERROR")
        assertEquals(1, r.u16(6), "one answer")
        assertContentEquals(listOf(listOf<Byte>(0, 0, 0, 0)).map { it.toByteArray() }.single(), DnsMessage.parseAddresses(r).single())
        val nx = DnsMessage.blockedResponse(q, nxdomain = true)
        assertEquals(3, nx.u16(2) and 0xF)
        assertEquals(0, nx.u16(6))
        val q6 = DnsMessage.parseQuery(DnsMessage.buildQuery(8, "bad.com", DnsMessage.TYPE_AAAA))!!
        assertEquals(16, DnsMessage.parseAddresses(DnsMessage.blockedResponse(q6)).single().size)
    }

    @Test fun `rewrite response contains cname then addresses of queried type`() {
        val q = DnsMessage.parseQuery(DnsMessage.buildQuery(9, "www.google.com", DnsMessage.TYPE_A))!!
        val ip = byteArrayOf(216.toByte(), 239.toByte(), 38, 120)
        val r = DnsMessage.rewriteResponse(q, "forcesafesearch.google.com", listOf(ip, ByteArray(16)))
        assertEquals(2, r.u16(6), "CNAME + one A (AAAA filtered)")
        assertContentEquals(ip, DnsMessage.parseAddresses(r).single())
    }

    @Test fun `ipv4 udp parse and reply`() {
        val payload = DnsMessage.buildQuery(1, "a.com", DnsMessage.TYPE_A)
        val pkt = ByteArray(28 + payload.size)
        pkt[0] = 0x45; pkt[2] = (pkt.size ushr 8).toByte(); pkt[3] = pkt.size.toByte(); pkt[8] = 64; pkt[9] = 17
        byteArrayOf(10, 111, 222.toByte(), 1).copyInto(pkt, 12); byteArrayOf(10, 111, 222.toByte(), 2).copyInto(pkt, 16)
        pkt[20] = 0xC3.toByte(); pkt[21] = 0x50; pkt[23] = 53
        val udpLen = 8 + payload.size; pkt[24] = (udpLen ushr 8).toByte(); pkt[25] = udpLen.toByte()
        payload.copyInto(pkt, 28)
        val d = assertNotNull(Ipv4Udp.parse(pkt))
        assertEquals(53, d.dstPort); assertEquals(0xC350, d.srcPort); assertEquals(payload.size, d.payloadLength)

        val reply = Ipv4Udp.buildReply(d, byteArrayOf(1, 2, 3))
        val back = assertNotNull(Ipv4Udp.parse(reply))
        assertEquals(53, back.srcPort); assertEquals(0xC350, back.dstPort)
        assertContentEquals(d.srcAddr, back.dstAddr)
        assertEquals(0, Ipv4Udp.checksum(reply, 0, 20), "valid header checksum sums to 0")
        // TCP and IPv6 are dropped
        assertNull(Ipv4Udp.parse(pkt.copyOf().also { it[9] = 6 }))
        assertNull(Ipv4Udp.parse(pkt.copyOf().also { it[0] = 0x60 }))
    }

    @Test fun `filter engine actions`() {
        val e = DnsFilterEngine(WebFilter())
        val pol = WebPolicy(blockDomains = listOf("bad.com"), safeSearch = true)
        fun q(name: String, t: Int = DnsMessage.TYPE_A) = DnsMessage.buildQuery(1, name, t)
        assertIs<DnsFilterEngine.Action.Respond>(e.onQuery(q("x.bad.com"), pol, emptyList()))
        assertIs<DnsFilterEngine.Action.Forward>(e.onQuery(q("good.com"), pol, emptyList()))
        assertIs<DnsFilterEngine.Action.Forward>(e.onQuery(q("x.bad.com"), null, emptyList()), "no policy yet")
        assertEquals("forcesafesearch.google.com", assertIs<DnsFilterEngine.Action.ResolveRewrite>(e.onQuery(q("www.google.com"), pol, emptyList())).target)
        assertIs<DnsFilterEngine.Action.Respond>(e.onQuery(q("www.google.com", 65), pol, emptyList()))
        val canary = assertIs<DnsFilterEngine.Action.Respond>(e.onQuery(q("use-application-dns.net"), pol, emptyList()))
        assertEquals(3, canary.response.u16(2) and 0xF)
    }

    private fun ByteArray.u16(off: Int) = (this[off].toInt() and 0xFF shl 8) or (this[off + 1].toInt() and 0xFF)
}
