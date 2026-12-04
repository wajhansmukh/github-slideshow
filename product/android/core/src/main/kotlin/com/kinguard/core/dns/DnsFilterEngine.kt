package com.kinguard.core.dns

import com.kinguard.core.model.WebPolicy
import com.kinguard.core.web.WebBlockReason
import com.kinguard.core.web.WebDecision
import com.kinguard.core.web.WebFilter

/**
 * Glue between raw DNS queries and [WebFilter]. Returns what the VPN loop should do;
 * the caller performs upstream I/O on a socket protected with VpnService.protect().
 */
class DnsFilterEngine(private val filter: WebFilter) {

    sealed interface Action {
        val question: DnsMessage.Question?
        val decision: WebDecision?

        /** Not a parseable query: forward as-is (or drop). */
        data class Forward(override val question: DnsMessage.Question?, override val decision: WebDecision?) : Action
        /** Answer locally with these bytes. */
        data class Respond(override val question: DnsMessage.Question, override val decision: WebDecision, val response: ByteArray) : Action
        /** Resolve [target] upstream (same qtype), then call [DnsMessage.rewriteResponse]. */
        data class ResolveRewrite(override val question: DnsMessage.Question, override val decision: WebDecision.Rewrite, val target: String) : Action
    }

    fun onQuery(payload: ByteArray, policy: WebPolicy?, extraAllow: Collection<String>): Action {
        val q = DnsMessage.parseQuery(payload) ?: return Action.Forward(null, null)
        if (policy == null) return Action.Forward(q, null)
        return when (val d = filter.decide(q.name, policy, extraAllow)) {
            is WebDecision.Allow -> Action.Forward(q, d)
            is WebDecision.Block -> Action.Respond(q, d, DnsMessage.blockedResponse(q, nxdomain = d.reason == WebBlockReason.ENCRYPTED_DNS_BYPASS))
            is WebDecision.Rewrite ->
                if (q.qtype == DnsMessage.TYPE_A || q.qtype == DnsMessage.TYPE_AAAA) Action.ResolveRewrite(q, d, d.targetHost)
                // HTTPS/SVCB etc. for a rewritten host: answer "no data" so the client falls back to A/AAAA.
                else Action.Respond(q, d, DnsMessage.rewriteResponse(q, d.targetHost, emptyList()))
        }
    }
}
