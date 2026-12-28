package io.github.raysit.eyeful

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.Socket

class RemoteServerTest {
  private val commands = mutableListOf<String>()
  private val server = RemoteServer("secret", { if (it == "index.html") "page".toByteArray() else null }, { "{\"version\":${it + 1}}" }, { synchronized(commands) { commands += it.getString("do") } }, { byteArrayOf(1, 2) }, { if (it == "123456") "secret" else null })
    .apply { start(0) }

  @After fun stop() = server.stop()

  private fun ask(text: String) = Socket("127.0.0.1", server.port).use {
    it.soTimeout = 5000
    it.getOutputStream().write(text.replace("\n", "\r\n").toByteArray())
    it.getInputStream().readBytes().decodeToString()
  }
  private fun status(text: String) = ask(text).split(' ')[1].toInt()

  @Test fun thePageIsOpenButTheTvIsNot() {
    assertTrue(ask("GET / HTTP/1.1\nHost: 127.0.0.1:1\n\n").endsWith("page"))
    assertEquals(401, status("GET /api/state HTTP/1.1\nHost: 127.0.0.1\n\n"))
    assertEquals(401, status("POST /api/command HTTP/1.1\nHost: 127.0.0.1\nAuthorization: Bearer wrong\nContent-Length: 0\n\n"))
    assertTrue(commands.isEmpty())
  }

  @Test fun withTheKeyItListens() {
    val auth = "Host: 127.0.0.1\nAuthorization: Bearer secret\n"
    assertTrue(ask("GET /api/state?since=4 HTTP/1.1\n$auth\n").endsWith("{\"version\":5}"))
    assertEquals(200, status("POST /api/command HTTP/1.1\n${auth}Content-Length: 12\n\n{\"do\":\"add\"}"))
    assertEquals(listOf("add"), commands)
    assertEquals(400, status("POST /api/command HTTP/1.1\n${auth}Content-Length: 3\n\nabc"))
  }

  @Test fun theNumberOnTheTvGivesTheKey() {
    fun pair(code: String) = ask("POST /api/pair HTTP/1.1\nHost: 127.0.0.1\nContent-Length: 17\n\n{\"code\":\"$code\"}")
    assertTrue(pair("123456").endsWith("{\"key\":\"secret\"}"))
    assertTrue(pair("123457").startsWith("HTTP/1.1 403"))
    assertEquals(401, status("GET /api/picture HTTP/1.1\nHost: 127.0.0.1\n\n"))
  }

  @Test fun otherWebsitesAreRefused() {
    fun from(origin: String) = status("POST /api/command HTTP/1.1\nHost: 127.0.0.1:8765\nOrigin: $origin\nAuthorization: Bearer secret\nContent-Length: 12\n\n{\"do\":\"add\"}")
    for (origin in listOf("https://evil.example", "null", "http://127.0.0.1", "https://127.0.0.1:8765", "chrome-extension://evil.example")) assertEquals(origin, 403, from(origin))
    assertTrue(commands.isEmpty())
    assertEquals(200, from("http://127.0.0.1:8765"))
    assertEquals(200, from("chrome-extension://${"a".repeat(32)}"))
    assertEquals(401, status("POST /api/command HTTP/1.1\nHost: 127.0.0.1\nOrigin: chrome-extension://${"a".repeat(32)}\nContent-Length: 12\n\n{\"do\":\"add\"}"))
  }

  @Test fun strangeRequestsAreRefused() {
    assertEquals(403, status("GET / HTTP/1.1\nHost: evil.example\n\n")) // a name that points at the TV
    assertEquals(404, status("GET /../secret.js HTTP/1.1\nHost: 127.0.0.1\n\n"))
    assertEquals(413, status("POST /api/command HTTP/1.1\nHost: 127.0.0.1\nContent-Length: 99999999\n\n"))
    assertEquals(431, status("GET / HTTP/1.1\nHost: 127.0.0.1\nX: ${"a".repeat(20_000)}\n\n"))
    assertEquals(400, status("nonsense\n\n"))
  }
}
