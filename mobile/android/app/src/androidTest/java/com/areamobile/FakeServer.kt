package com.areamobile

import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import kotlin.concurrent.thread

/** A small AREA server on the device, so the scan needs no backend and always sees the same data. */
class FakeServer : AutoCloseable {
  private val socket = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
  val url = "http://127.0.0.1:${socket.localPort}"

  init {
    thread(isDaemon = true) {
      try {
        while (true) {
          val client = socket.accept()
          thread(isDaemon = true) { client.use(::answer) }
        }
      } catch (_: SocketException) {
        // closed
      }
    }
  }

  override fun close() = socket.close()

  private fun answer(client: Socket) {
    val input = client.getInputStream().bufferedReader()
    val (method, target) = (input.readLine() ?: return).split(" ")
    var length = 0
    while (true) {
      val header = input.readLine() ?: return
      if (header.isEmpty()) break
      if (header.startsWith("content-length:", ignoreCase = true)) {
        length = header.substringAfter(':').trim().toInt()
      }
    }
    val body = CharArray(length).also { input.read(it) }.concatToString()
    val (status, json) = route(method, target.substringBefore('?'), body)
    val bytes = json.toByteArray()
    client.getOutputStream().apply {
      write(
        "HTTP/1.1 $status X\r\nContent-Type: application/json\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n"
          .toByteArray())
      write(bytes)
      flush()
    }
  }

  private fun route(method: String, path: String, body: String): Pair<Int, String> =
    when {
      path == "/ping" -> 200 to """{"status":"ok"}"""
      path == "/auth/register" ->
        if ("refused" in body) 500 to """{"error":"internal_error"}"""
        else 202 to """{"status":"verification_sent"}"""
      path == "/auth/login" ->
        if ("wrong" in body) 401 to """{"error":"invalid_credentials"}"""
        else 200 to """{"access_token":"scan-token","token_type":"Bearer","expires_in":3600}"""
      path == "/auth/me" -> 200 to USER
      path == "/about.json" -> 200 to ABOUT
      path == "/services" -> 200 to LINKED
      path == "/workflows" -> 200 to "[$ACTIVE,$PAUSED]"
      path == "/workflows/w1" && method == "PATCH" -> 500 to """{"error":"internal_error"}"""
      path == "/workflows/w1" -> 200 to ACTIVE
      path == "/workflows/w2" -> 200 to PAUSED
      path == "/workflows/w1/trigger" -> 202 to """{"run_id":"$RUN_ID"}"""
      path.endsWith("/runs") -> 200 to RUNS
      path.startsWith("/runs/") -> 200 to RUN
      else -> 404 to """{"error":"not_found"}"""
    }

  private companion object {
    const val RUN_ID = "aaaa1111-1111-4111-8111-111111111111"
    const val USER = """{"id":"u1","email":"alice@example.com"}"""
    const val LINKED =
      """[{"service":"github","scopes":"repo read:user","linked_at":"2026-11-20T09:00:00Z"}]"""
    const val ABOUT =
      """{"client":{"host":"127.0.0.1"},"server":{"schema_version":1,"current_time":1795217823,"services":[
      {"name":"github","description":"GitHub repositories and issues.","oauth2":true,"actions":[
        {"name":"new_issue","type":"github.new_issue","description":"A new issue is opened in a repository.",
         "inputs":[{"key":"repo","type":"string","required":true,"description":"Repository, as owner/name."}],"outputs":[]}],"reactions":[]},
      {"name":"discord","description":"Discord messages.","oauth2":true,"actions":[],"reactions":[
        {"name":"send_message","type":"discord.send_message","description":"Sends a message to a channel.","inputs":[],"outputs":[]}]},
      {"name":"timer","description":"Dates and times.","oauth2":false,"actions":[
        {"name":"every_day","type":"timer.every_day","description":"Every day at a set time.","inputs":[],"outputs":[]}],"reactions":[]}]}}"""
    const val DATES = """"created_at":"2026-11-22T08:00:00Z","updated_at":"2026-11-22T08:00:00Z""""
    const val GRAPH =
      """"nodes":[
      {"id":"issue","kind":"trigger","type":"github.new_issue","config":{"repo":"area/demo"}},
      {"id":"is_bug","kind":"condition","type":"condition","config":{"left":"{{trigger.title}}","operator":"contains","right":"bug"}},
      {"id":"tell","kind":"reaction","type":"discord.send_message","config":{"content":"New bug"}},
      {"id":"other","kind":"reaction","type":"discord.send_message","config":{"content":"Not a bug"}}],
      "edges":[{"from":"issue","to":"is_bug"},{"from":"is_bug","to":"tell","branch":"true"},{"from":"is_bug","to":"other","branch":"false"}]"""
    const val ACTIVE = """{"id":"w1","name":"Bug alerts","enabled":true,$DATES,$GRAPH}"""
    const val PAUSED = """{"id":"w2","name":"Morning mail","enabled":false,$DATES,$GRAPH}"""
    const val TIMES =
      """"started_at":"2026-11-22T08:00:01Z","finished_at":"2026-11-22T08:00:02.450Z""""
    const val NO_TIMES = """"started_at":null,"finished_at":null"""
    const val ERROR = """"error":"node tell: discord: the account is not linked""""

    fun run(id: String, status: String, times: String, error: String) =
      """{"id":"$id","workflow_id":"w1","status":"$status","created_at":"2026-11-22T08:00:00Z",$times,$error}"""

    val RUNS =
      listOf(
          run(RUN_ID, "FAILED", TIMES, ERROR),
          run("bbbb1111-1111-4111-8111-111111111111", "SUCCEEDED", TIMES, """"error":null"""),
          run("cccc1111-1111-4111-8111-111111111111", "DEAD", TIMES, ERROR),
          run(
            "dddd1111-1111-4111-8111-111111111111",
            "PENDING",
            NO_TIMES,
            """"error":null"""))
        .joinToString(",", "[", "]")

    fun step(id: String, status: String, attempt: Int, output: String, error: String) =
      """{"node_id":"$id","status":"$status","attempt":$attempt,${if (attempt > 0) TIMES else NO_TIMES},"next_retry_at":null,"output":$output,"error":$error}"""

    val RUN =
      """{"id":"$RUN_ID","workflow_id":"w1","status":"FAILED","created_at":"2026-11-22T08:00:00Z",$TIMES,$ERROR,
      "trigger_payload":{"title":"A bug","number":7},"steps":[
      ${step("issue", "SUCCEEDED", 1, """{"title":"A bug","number":7}""", "null")},
      ${step("is_bug", "SUCCEEDED", 1, """{"result":true}""", "null")},
      ${step("tell", "FAILED", 3, "null", """"discord: the account is not linked"""")},
      ${step("other", "SKIPPED", 0, "null", "null")}]}"""
  }
}
