package com.kinguard.agent.net

import com.kinguard.agent.data.TokenVault
import com.kinguard.core.model.Event
import com.kinguard.core.model.EventsUpload
import com.kinguard.core.model.EventsUploadResponse
import com.kinguard.core.model.KinJson
import com.kinguard.core.model.PairRequest
import com.kinguard.core.model.PairResponse
import com.kinguard.core.model.Policy
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.IOException

sealed interface ApiResult<out T> {
    data class Ok<T>(val value: T) : ApiResult<T>
    /** Token revoked / device removed by the parent. */
    data object Unauthorized : ApiResult<Nothing>
    /** 4xx other than 401/408/429: will not succeed on retry. */
    data class Rejected(val code: Int, val body: String?) : ApiResult<Nothing>
    /** Network error, timeout, 5xx, 408, 429: retry later. */
    data class Retryable(val cause: String) : ApiResult<Nothing>
}

/** REST client for the device endpoints in CONTRACT.md. */
class ApiClient(
    private val http: OkHttpClient,
    private val baseUrl: String,
    private val vault: TokenVault,
    /** Called with the server's Date header (ms) on every response: feeds the trusted clock. */
    private val onServerTime: (Long) -> Unit,
) {
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    suspend fun pair(req: PairRequest): ApiResult<PairResponse> =
        call(Request.Builder().url("$baseUrl/v1/devices/pair").post(KinJson.encodeToString(PairRequest.serializer(), req).toRequestBody(jsonType)).build(), auth = false) {
            KinJson.decodeFromString(PairResponse.serializer(), it)
        }

    suspend fun postEvents(events: List<Event>): ApiResult<EventsUploadResponse> =
        call(Request.Builder().url("$baseUrl/v1/devices/events").post(KinJson.encodeToString(EventsUpload.serializer(), EventsUpload(events)).toRequestBody(jsonType)).build()) {
            KinJson.decodeFromString(EventsUploadResponse.serializer(), it)
        }

    suspend fun getPolicy(): ApiResult<Policy> =
        call(Request.Builder().url("$baseUrl/v1/devices/policy").get().build()) { KinJson.decodeFromString(Policy.serializer(), it) }

    @Serializable private data class PushTokenBody(val provider: String, val token: String)

    /**
     * NOT IN CONTRACT (proposed, see CONTRACT-NOTES.md): register an FCM token so the backend
     * can wake the device when the WebSocket is down. A 404 is treated as "not supported yet".
     */
    suspend fun registerPushToken(provider: String, token: String): ApiResult<Unit> =
        call(Request.Builder().url("$baseUrl/v1/devices/push-token").post(KinJson.encodeToString(PushTokenBody.serializer(), PushTokenBody(provider, token)).toRequestBody(jsonType)).build()) { }

    private suspend fun <T> call(request: Request, auth: Boolean = true, parse: (String) -> T): ApiResult<T> = withContext(Dispatchers.IO) {
        val req = if (auth) {
            val token = vault.deviceToken ?: return@withContext ApiResult.Unauthorized
            request.newBuilder().header("Authorization", "Bearer $token").build()
        } else request
        try {
            http.newCall(req).execute().use { resp ->
                reportServerTime(resp)
                val body = resp.body?.string()
                when {
                    resp.isSuccessful -> runCatching { ApiResult.Ok(parse(body.orEmpty())) }
                        .getOrElse { ApiResult.Rejected(resp.code, "unparseable response: ${it.message}") }
                    resp.code == 401 -> ApiResult.Unauthorized
                    resp.code == 408 || resp.code == 429 || resp.code >= 500 -> ApiResult.Retryable("HTTP ${resp.code}")
                    else -> ApiResult.Rejected(resp.code, body)
                }
            }
        } catch (e: IOException) {
            ApiResult.Retryable(e.message ?: e.javaClass.simpleName)
        }
    }

    private fun reportServerTime(resp: Response) {
        val date = resp.headers.getDate("Date") ?: return
        // Date has 1 s resolution; good enough for a 2-minute tamper tolerance.
        onServerTime(date.time)
    }
}
