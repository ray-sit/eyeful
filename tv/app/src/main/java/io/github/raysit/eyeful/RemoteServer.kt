package io.github.raysit.eyeful

import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.security.MessageDigest
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.SynchronousQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/**
 * The web page that turns a phone into the remote control, and what it asks for. It is a web server for
 * the home network, so anyone on that network can reach it: only who has the key from the QR code is answered.
 */
class RemoteServer(
  private val key: String,
  private val file: (name: String) -> ByteArray?,
  private val state: (since: Long) -> String, // waits until there is something newer
  private val command: (JSONObject) -> Unit,
  private val picture: () -> ByteArray?, // of the TV, as a JPEG
  private val pair: (code: String) -> String?, // the key, for the code on the TV
) {
  private var socket: ServerSocket? = null
  private val threads = ThreadPoolExecutor(0, 24, 30, TimeUnit.SECONDS, SynchronousQueue())
  val port get() = socket?.localPort ?: 0

  fun start(wanted: Int) {
    val server = ServerSocket()
    server.reuseAddress = true
    try {
      server.bind(InetSocketAddress(wanted))
    } catch (_: IOException) {
      server.bind(InetSocketAddress(0)) // in use: any other one
    }
    socket = server
    Thread({ accept(server) }, "remote").apply { isDaemon = true }.start()
  }

  fun stop() {
    socket?.close()
    threads.shutdownNow()
  }

  private fun accept(server: ServerSocket) {
    while (!server.isClosed) {
      val client = try { server.accept() } catch (_: IOException) { return }
      try {
        threads.execute { client.use(::answer) }
      } catch (_: RejectedExecutionException) { // too many at once
        client.close()
      }
    }
  }

  private class Request(val method: String, val path: String, val query: String, val headers: Map<String, String>, val body: String)
  private class Refused(val status: String) : Exception()

  private fun answer(client: Socket) {
    try {
      client.soTimeout = 10_000
      val (type, body) = try {
        reply(read(client.getInputStream()))
      } catch (e: Refused) {
        return send(client, e.status, "text/plain", ByteArray(0))
      }
      send(client, "200 OK", type, body)
    } catch (_: IOException) { // the phone went away
    } catch (_: InterruptedException) { // the app stops
    }
  }

  private fun reply(request: Request): Pair<String, ByteArray> {
    // A website that points its own name at the TV could otherwise pose as this page.
    if (!Regex("""\d{1,3}(\.\d{1,3}){3}(:\d+)?""").matches(request.headers["host"] ?: "")) throw Refused("403 Forbidden")
    // Another website may send requests here from your browser, which then says where they come from.
    // A website cannot pose as an extension, and Eyeful's needs the key too.
    if (request.headers["origin"]?.let { it != "http://${request.headers["host"]}" && !EXTENSION.matches(it) } == true) throw Refused("403 Forbidden")
    if (request.method == "GET" && !request.path.startsWith("/api/")) {
      val name = request.path.removePrefix("/").ifEmpty { "index.html" }
      val type = TYPES[name.substringAfterLast('.')]
      if (type == null || !Regex("[a-z-]+\\.[a-z]+").matches(name)) throw Refused("404 Not Found")
      return type to (file(name) ?: throw Refused("404 Not Found"))
    }
    if (request.method == "POST" && request.path == "/api/pair") {
      // One try a second in all, so the code cannot be guessed while it is on the screen.
      val found = synchronized(pair) { Thread.sleep(1000); pair(parse(request.body).optString("code")) } ?: throw Refused("403 Forbidden")
      return JSON to JSONObject().put("key", found).toString().toByteArray()
    }
    val given = request.headers["authorization"]?.removePrefix("Bearer ") ?: ""
    if (!MessageDigest.isEqual(given.toByteArray(), key.toByteArray())) throw Refused("401 Unauthorized")
    if (request.method == "GET" && request.path == "/api/picture") return "image/jpeg" to (picture() ?: throw Refused("503 Service Unavailable"))
    return JSON to when (request.method to request.path) {
      "GET" to "/api/state" -> state(request.query.removePrefix("since=").toLongOrNull() ?: -1).toByteArray()
      "POST" to "/api/command" -> {
        command(parse(request.body))
        "{}".toByteArray()
      }
      else -> throw Refused("404 Not Found")
    }
  }

  private fun parse(body: String) = try { JSONObject(body) } catch (_: JSONException) { throw Refused("400 Bad Request") }

  private fun read(input: InputStream): Request {
    var budget = 16_384
    fun line(): String {
      val text = StringBuilder()
      while (true) {
        val c = input.read()
        if (c < 0) throw IOException("closed")
        if (--budget < 0) throw Refused("431 Request Header Fields Too Large")
        if (c == '\n'.code) return text.toString().trimEnd('\r')
        text.append(c.toChar())
      }
    }
    val first = line().split(' ')
    if (first.size != 3) throw Refused("400 Bad Request")
    val headers = generateSequence { line().ifEmpty { null } }.associate {
      it.substringBefore(':').trim().lowercase() to it.substringAfter(':', "").trim()
    }
    val length = headers["content-length"]?.let { it.toIntOrNull() ?: throw Refused("400 Bad Request") } ?: 0
    if (length !in 0..MAX_BODY) throw Refused("413 Content Too Large")
    val body = ByteArray(length)
    var at = 0
    while (at < length) {
      val n = input.read(body, at, length - at)
      if (n < 0) throw IOException("closed")
      at += n
    }
    return Request(first[0], first[1].substringBefore('?'), first[1].substringAfter('?', ""), headers, String(body))
  }

  private fun send(client: Socket, status: String, type: String, body: ByteArray) {
    val head = listOf(
      "HTTP/1.1 $status", "Content-Type: $type", "Content-Length: ${body.size}", "Connection: close", "Cache-Control: no-store",
      "Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "X-Content-Type-Options: nosniff", "Referrer-Policy: no-referrer",
    ).joinToString("\r\n", postfix = "\r\n\r\n")
    client.getOutputStream().apply { write(head.toByteArray() + body); flush() }
  }

  private companion object {
    const val MAX_BODY = 16_384
    val EXTENSION = Regex("chrome-extension://[a-p]{32}")
    const val JSON = "application/json"
    val TYPES = mapOf("html" to "text/html; charset=utf-8", "js" to "text/javascript; charset=utf-8", "css" to "text/css; charset=utf-8", "svg" to "image/svg+xml")
  }
}
