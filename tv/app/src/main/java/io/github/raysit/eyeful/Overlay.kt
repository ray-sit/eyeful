package io.github.raysit.eyeful

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import android.view.View
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter

/** What lies over the pages: the outline of the active pane, its number, the pointer, and the QR code. */
class Overlay(context: Context) : View(context) {
  class Label(val number: Int, val title: String, val hasSound: Boolean)

  private val unit get() = height / 1080f // everything below is for a TV of 1920 x 1080
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
  private val text = TextPaint(Paint.ANTI_ALIAS_FLAG)
  private val logo = context.getDrawable(R.drawable.icon)!!
  private var glows = emptyList<Paint>()
  private var outline: Cell? = null
  private var label: Label? = null
  private var pointer: Pair<Float, Float>? = null
  private var code: Bitmap? = null
  private var address: String? = null
  private var number = ""
  private var note = ""
  private var isCard = false
  private val hideOutline = Runnable { outline = null; invalidate() }
  private val hidePointer = Runnable { pointer = null; invalidate() }
  val showsCode get() = code != null

  fun outline(cell: Cell?, label: Label?) {
    outline = cell
    this.label = label
    removeCallbacks(hideOutline)
    postDelayed(hideOutline, 3500)
    invalidate()
  }

  fun point(x: Float, y: Float) {
    pointer = x to y
    removeCallbacks(hidePointer)
    postDelayed(hidePointer, 5000)
    invalidate()
  }

  /** Shows the QR code, or without a network only the note. As a card it leaves the pages in view. */
  fun showCode(link: String?, number: String, note: String, isCard: Boolean) {
    this.isCard = isCard
    this.number = number
    this.note = note
    address = link?.substringBefore("/#")
    code = if (link == null) Bitmap.createBitmap(1, 1, Bitmap.Config.RGB_565) else qr(link)
    // All of this is drawn, so a screen reader needs it in words.
    contentDescription = (if (link == null) "Eyeful. This TV is not on a network. " else "Eyeful. On a phone or computer, open $address and enter ${number.take(3)} ${number.drop(3)}. ") + note.trim()
    invalidate()
  }

  fun hideCode() {
    code = null
    contentDescription = null
    invalidate()
  }

  private fun qr(link: String): Bitmap {
    val bits = QRCodeWriter().encode(link, BarcodeFormat.QR_CODE, 0, 0, mapOf(EncodeHintType.MARGIN to 0))
    val pixels = IntArray(bits.width * bits.height) { if (bits[it % bits.width, it / bits.width]) Color.BLACK else Color.WHITE }
    return Bitmap.createBitmap(pixels, bits.width, bits.height, Bitmap.Config.RGB_565)
  }

  private fun write(canvas: Canvas, words: String, x: Float, y: Float, size: Float, color: Int, bold: Boolean = false, room: Float = 0f) {
    text.textSize = size * unit
    text.color = color
    text.typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
    canvas.drawText(if (room > 0) TextUtils.ellipsize(words, text, room, TextUtils.TruncateAt.END).toString() else words, x, y, text)
  }

  /** The navy of the store pictures, with the two blues of the logo in opposite corners. */
  override fun onSizeChanged(w: Int, h: Int, oldW: Int, oldH: Int) {
    fun glow(x: Float, y: Float, radius: Float, color: Int) = Paint(Paint.DITHER_FLAG).apply { // without dithering a TV shows rings
      shader = RadialGradient(x * w, y * h, radius * w, color, color and 0xFFFFFF, Shader.TileMode.CLAMP)
    }
    glows = if (w == 0 || h == 0) emptyList() else listOf(glow(.05f, 0f, .75f, 0xB32F5FD0.toInt()), glow(1f, 1.1f, .55f, 0x596F9BFF))
  }

  override fun onDraw(canvas: Canvas) {
    code?.let { if (!isCard) return drawCode(canvas, it) }
    outline?.let { cell ->
      fill.style = Paint.Style.STROKE
      fill.strokeWidth = 6 * unit
      fill.color = BLUE
      val half = 3 * unit
      canvas.drawRect(cell.x + half, cell.y + half, cell.x + cell.width - half, cell.y + cell.height - half, fill)
      fill.style = Paint.Style.FILL
      label?.let { drawLabel(canvas, cell, it) }
    }
    pointer?.let { (x, y) ->
      fill.color = 0x99000000.toInt()
      canvas.drawCircle(x, y, 17 * unit, fill)
      fill.color = Color.WHITE
      canvas.drawCircle(x, y, 12 * unit, fill)
    }
    code?.let { drawCard(canvas, it) }
  }

  private fun drawCard(canvas: Canvas, code: Bitmap) {
    val room = 460 * unit
    val words = listOfNotNull(if (address == null) "This TV is not on a network. Connect it to your Wi-Fi, and the code appears here.\n" else null, note.trim()).joinToString("\n")
    text.textSize = 26 * unit
    text.color = AMBER
    text.typeface = Typeface.DEFAULT
    val notes = StaticLayout.Builder.obtain(words, 0, words.length, text, room.toInt()).setLineSpacing(8 * unit, 1f).build()
    val body = if (address == null) 120 * unit else 850 * unit
    val box = RectF(0f, 0f, 560 * unit, body + notes.height + 40 * unit).apply { offset(width - 60 * unit - width(), (height - height()) / 2) }
    val left = box.left + 50 * unit
    fun y(down: Int) = box.top + down * unit
    fill.style = Paint.Style.FILL
    fill.color = NAVY
    canvas.drawRoundRect(box, 28 * unit, 28 * unit, fill)
    logo.setBounds(left.toInt(), y(40).toInt(), (left + 56 * unit).toInt(), y(96).toInt())
    logo.draw(canvas)
    write(canvas, "Remote control", left + 74 * unit, y(82), 38f, Color.WHITE, true)
    if (address != null) {
      write(canvas, "Scan the code with your phone", left, y(148), 28f, SOFT)
      drawQr(canvas, code, RectF(left, y(172), left + room, y(172) + room))
      write(canvas, "Or on a computer, open", left, y(680), 26f, SOFT)
      write(canvas, address!!, left, y(722), 34f, Color.WHITE, true)
      write(canvas, "and enter this number", left, y(766), 26f, SOFT)
      write(canvas, "${number.take(3)} ${number.drop(3)}", left, y(826), 56f, AMBER, true)
    }
    // Measured above, but writing has changed the size and colour since.
    text.textSize = 26 * unit
    text.color = if (address == null) AMBER else SOFT
    text.typeface = Typeface.DEFAULT
    canvas.save()
    canvas.translate(left, box.top + body)
    notes.draw(canvas)
    canvas.restore()
  }

  private fun drawQr(canvas: Canvas, code: Bitmap, at: RectF) {
    fill.style = Paint.Style.FILL
    fill.color = Color.WHITE
    canvas.drawRoundRect(at, 24 * unit, 24 * unit, fill)
    val edge = at.width() * 4 / (code.width + 8) // phones need four squares of white around it
    canvas.drawBitmap(code, Rect(0, 0, code.width, code.height), RectF(at.left + edge, at.top + edge, at.right - edge, at.bottom - edge), null) // sharp, not smoothed
  }

  private fun drawLabel(canvas: Canvas, cell: Cell, label: Label) {
    val pad = 18 * unit
    val room = cell.width - 6 * pad
    text.textSize = 28 * unit
    text.typeface = Typeface.DEFAULT
    val title = TextUtils.ellipsize(label.title, text, minOf(room, 560 * unit), TextUtils.TruncateAt.END).toString()
    val number = label.number.toString()
    val box = RectF(cell.x + pad, cell.y + pad, cell.x + pad + 116 * unit + text.measureText(title) + (if (title.isEmpty()) 0f else pad), cell.y + pad + 68 * unit)
    fill.color = 0xE61D2027.toInt()
    canvas.drawRoundRect(box, 10 * unit, 10 * unit, fill)
    write(canvas, number, box.left + 22 * unit, box.top + 50 * unit, 44f, if (label.hasSound) AMBER else BLUE, true)
    drawSpeaker(canvas, box.left + 62 * unit, box.top + 34 * unit, label.hasSound)
    write(canvas, title, box.left + 110 * unit, box.top + 44 * unit, 28f, Color.WHITE)
  }

  /** The same as in the remote: with waves, or crossed out. */
  private fun drawSpeaker(canvas: Canvas, x: Float, y: Float, hasSound: Boolean) {
    fill.style = Paint.Style.STROKE
    fill.strokeWidth = 3 * unit
    fill.strokeCap = Paint.Cap.ROUND
    fill.strokeJoin = Paint.Join.ROUND
    fill.color = if (hasSound) AMBER else SOFT
    val path = Path()
    listOf(0f to -4f, 5f to -4f, 12f to -11f, 12f to 11f, 5f to 4f, 0f to 4f).forEachIndexed { i, (dx, dy) ->
      if (i == 0) path.moveTo(x + dx * unit, y + dy * unit) else path.lineTo(x + dx * unit, y + dy * unit)
    }
    path.close()
    if (hasSound) for (r in listOf(7f, 14f)) path.addArc(RectF(x + (13 - r) * unit, y - r * unit, x + (13 + r) * unit, y + r * unit), -45f, 90f)
    else {
      path.moveTo(x + 18 * unit, y - 5 * unit); path.lineTo(x + 28 * unit, y + 5 * unit)
      path.moveTo(x + 28 * unit, y - 5 * unit); path.lineTo(x + 18 * unit, y + 5 * unit)
    }
    canvas.drawPath(path, fill)
    fill.style = Paint.Style.FILL
  }

  private fun drawCode(canvas: Canvas, code: Bitmap) {
    canvas.drawColor(NAVY)
    for (glow in glows) canvas.drawPaint(glow)
    val left = 180 * unit
    logo.setBounds(left.toInt(), (378 * unit).toInt(), (left + 112 * unit).toInt(), (490 * unit).toInt())
    logo.draw(canvas)
    write(canvas, "Eyeful", left + 140 * unit, 466 * unit, 88f, Color.WHITE, true)
    var y = 580 * unit
    fun line(words: String, color: Int = SOFT) { write(canvas, words, left, y, 36f, color, room = width - left - 760 * unit); y += 58 * unit }
    if (address == null) {
      line("This TV is not on a network.", AMBER)
      line("Connect it to your Wi-Fi, and the code appears here.")
      return
    }
    line("Scan the code with your phone to choose what to watch.", Color.WHITE)
    line("It must be on the same network as this TV.")
    line("Only share the code with people who may control it.")
    y += 40 * unit
    for (part in note.lines().filter { it.isNotEmpty() }) line(part, AMBER)
    val size = 520 * unit
    val at = RectF(width - 180 * unit - size, 180 * unit, width - 180 * unit, 180 * unit + size)
    drawQr(canvas, code, at)
    write(canvas, "Or on a computer, open", at.left, at.bottom + 54 * unit, 28f, SOFT)
    write(canvas, address!!, at.left, at.bottom + 100 * unit, 36f, Color.WHITE, true)
    write(canvas, "and enter this number", at.left, at.bottom + 146 * unit, 28f, SOFT)
    write(canvas, "${number.take(3)} ${number.drop(3)}", at.left, at.bottom + 214 * unit, 64f, AMBER, true)
  }

  private companion object {
    const val BLUE = 0xFF6F9BFF.toInt()
    const val AMBER = 0xFFFFB52E.toInt()
    const val NAVY = 0xFF17214D.toInt()
    const val SOFT = 0xFFCDD3E0.toInt()
  }
}
