package com.kinguard.agent

import java.time.Duration

object Config {
    /** Virtual addresses of the DNS-only VPN. Only DNS_ADDR (and HIJACKED_DNS_IPS) are routed. */
    const val VPN_ADDR = "10.111.222.1"
    const val DNS_ADDR = "10.111.222.2"

    /**
     * Well-known public resolvers. Routing them into the TUN means apps that hard-code
     * 8.8.8.8 etc. still hit our filter on UDP/53, and DoH/DoT to these IPs (TCP 443/853) is
     * dropped, which forces a fallback to system DNS.
     */
    val HIJACKED_DNS_IPS = listOf(
        "8.8.8.8", "8.8.4.4", "1.1.1.1", "1.0.0.1", "9.9.9.9", "149.112.112.112",
        "208.67.222.222", "208.67.220.220", "94.140.14.14", "94.140.15.15",
    )
    const val FALLBACK_UPSTREAM_DNS = "8.8.8.8"

    val ENFORCE_TICK: Duration = Duration.ofSeconds(15)
    val USAGE_REFRESH: Duration = Duration.ofSeconds(60)
    val USAGE_REPORT: Duration = Duration.ofMinutes(15)
    val HEARTBEAT: Duration = Duration.ofMinutes(5)
    val LOCATION_INTERVAL: Duration = Duration.ofMinutes(15)
    val WS_PING: Duration = Duration.ofSeconds(25)
    const val MINUTES_LEFT_WARNING = 5
}
