package com.kinguard.core.model

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement

/** Wire envelope: `Command { id, type, issuedAt, data }`. */
@Serializable
data class Command(
    val id: String,
    val type: String,
    val issuedAt: String,
    val data: JsonObject = JsonObject(emptyMap()),
)

object CommandTypes {
    const val POLICY_UPDATE = "policy_update"
    const val LOCK_NOW = "lock_now"
    const val UNLOCK = "unlock"
    const val LOCATE_NOW = "locate_now"
    const val REQUEST_ANSWER = "request_answer"
}

/** Ack frame the device sends for commands other than policy_update: `{ "commandId": "..." }`. */
@Serializable
data class CommandAck(val commandId: String)

@Serializable data class PolicyUpdateData(val policy: Policy)
@Serializable data class LockNowData(val until: String? = null)
/**
 * `requestId` is the server's Request.id. The backend generates it, so it is NOT the id of the
 * `request` Event the device sent. [eventId] is a proposed additive field that lets the device
 * map the answer to its own pending request (see CONTRACT-NOTES.md).
 */
@Serializable data class RequestAnswerData(val requestId: String, val approved: Boolean, val minutes: Int? = null, val eventId: String? = null)

/** Typed view of a [Command]; [Unknown] keeps the agent forward compatible. */
sealed interface ParsedCommand {
    val id: String

    data class PolicyUpdate(override val id: String, val policy: Policy) : ParsedCommand
    data class LockNow(override val id: String, val until: String?) : ParsedCommand
    data class Unlock(override val id: String) : ParsedCommand
    data class LocateNow(override val id: String) : ParsedCommand
    data class RequestAnswer(override val id: String, val data: RequestAnswerData) : ParsedCommand
    data class Unknown(override val id: String, val type: String) : ParsedCommand
    data class Malformed(override val id: String, val type: String, val error: String) : ParsedCommand

    companion object {
        fun parse(cmd: Command): ParsedCommand = try {
            when (cmd.type) {
                CommandTypes.POLICY_UPDATE ->
                    PolicyUpdate(cmd.id, KinJson.decodeFromJsonElement<PolicyUpdateData>(cmd.data).policy)
                CommandTypes.LOCK_NOW -> LockNow(cmd.id, KinJson.decodeFromJsonElement<LockNowData>(cmd.data).until)
                CommandTypes.UNLOCK -> Unlock(cmd.id)
                CommandTypes.LOCATE_NOW -> LocateNow(cmd.id)
                CommandTypes.REQUEST_ANSWER ->
                    RequestAnswer(cmd.id, KinJson.decodeFromJsonElement<RequestAnswerData>(cmd.data))
                else -> Unknown(cmd.id, cmd.type)
            }
        } catch (e: Exception) {
            Malformed(cmd.id, cmd.type, e.message ?: e::class.simpleName.orEmpty())
        }
    }
}
