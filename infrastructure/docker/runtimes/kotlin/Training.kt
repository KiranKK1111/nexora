// Compiled once while the image is built, so the JVM can record which parts of
// the compiler a typical small program needs. It is never run and never shown
// to anyone; it only has to use the everyday parts of the language.
import java.util.Scanner

interface Shape { fun area(): Double }
data class Circle(val r: Double) : Shape { override fun area() = Math.PI * r * r }
data class Rect(val w: Double, val h: Double) : Shape { override fun area() = w * h }
sealed class Result<out T> { data class Ok<T>(val value: T) : Result<T>(); data class Err(val message: String) : Result<Nothing>() }
enum class Level { LOW, HIGH }
object Counter { var n = 0; fun next() = ++n }
class Stack<T> { private val items = ArrayDeque<T>(); fun push(x: T) { items.addLast(x) }; fun pop(): T? = items.removeLastOrNull(); val size get() = items.size }

fun String.shout() = uppercase() + "!"
fun <T : Comparable<T>> largest(xs: List<T>): T? = xs.maxOrNull()
fun parse(s: String): Result<Int> = s.trim().toIntOrNull()?.let { Result.Ok(it) } ?: Result.Err("not a number: $s")
tailrec fun gcd(a: Int, b: Int): Int = if (b == 0) a else gcd(b, a % b)
inline fun <T> timed(block: () -> T): T { val t = System.nanoTime(); return block().also { check(System.nanoTime() >= t) } }

fun main(args: Array<String>) {
    val shapes: List<Shape> = listOf(Circle(1.0), Rect(2.0, 3.0))
    val total = shapes.sumOf { it.area() }
    val words = "the quick brown fox jumps over the lazy dog".split(" ")
    val counts = words.groupingBy { it.first() }.eachCount().toSortedMap()
    val evens = (1..20).filter { it % 2 == 0 }.map { it * it }.take(3)
    val stack = Stack<String>().apply { push("a"); push("b") }
    val level = if (total > 5) Level.HIGH else Level.LOW
    val text = when (val r = parse(readLine() ?: "42")) {
        is Result.Ok -> "ok ${r.value}"
        is Result.Err -> r.message
    }
    val grid = Array(3) { i -> IntArray(3) { j -> i * j } }
    var sum = 0
    for (row in grid) for (cell in row) sum += cell
    val sc = Scanner("7 8")
    val pair = sc.nextInt() to sc.nextInt()
    val builder = StringBuilder()
    for ((i, w) in words.withIndex()) if (i < 2) builder.append(w.shout()).append(' ')
    try {
        require(stack.size == 2) { "bad size" }
        val x: String? = null
        println(x?.length ?: Counter.next())
    } catch (e: IllegalArgumentException) {
        println(e.message)
    } finally {
        println("done")
    }
    val (first, second) = pair
    println("%.2f %s %s %s %s %d %d %s %d %s".format(total, counts, evens, level, text, sum, gcd(first, second), builder.trim(), timed { largest(listOf(3, 9, 4)) ?: 0 }, stack.pop()))
    do { sum-- } while (sum > 0)
    println(mutableMapOf("a" to 1).also { it["b"] = 2 }.entries.joinToString { "${it.key}=${it.value}" })
}
