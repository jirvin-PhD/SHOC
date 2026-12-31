// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.

/* Correlation - 1.3's cross-correlation of two channels, of the whole field.
 *
 * Writes the surface FD Math's "Correlate ... do" writes, for images of any
 * size, on JTransforms 2.4 (jars/jtransforms-2.4.jar, on the Fiji-Latest base
 * update site, so in every Fiji). ImageJ's FHT, under FD Math, takes only
 * power-of-two squares, so through it the correlation would use the
 * centre's largest one: 2048 of a 2464 x 2056 frame, 1024 of anything whose
 * short side is 1024-2047 px. TetraSpeck beads showed channel 4's offset varies
 * by about 1 px across the field, so the centre's local offset sat up to 0.45 px
 * from the field's. 1.3 aligns the full field.
 *
 * Two modes:
 *   pad       what 1.3 uses. Both images zero-padded to at least width + search
 *             and height + search, so every lag within the search range is the
 *             plain sum over the pixels where the two images really overlap: no
 *             wrap-around, nothing invented (zeros add nothing to a sum of
 *             products). Sizes are rounded up to 2^a 3^b 5^c, which JTransforms
 *             transforms fastest.
 *   circular  the images exactly as given, wrapping at the edges, as FD Math
 *             does. Not used by 1.3: it is how the equivalence with FD Math is
 *             re-checked (on a power-of-two square it gives FD Math's surface).
 *
 * The surface: C[k] = sum_j ref[j + k] * mov[j], i.e. IFFT(F_ref * conj(F_mov)),
 * centred so that zero lag sits at (floor(W/2), floor(H/2)) as in FD Math's
 * output; a moving channel whose content sits at +d peaks at -d, the correction
 * to apply. Shown as a new 32-bit image; in batch mode ImagePlus.show() registers
 * it as a batch image.
 *
 * Measured:
 * circular on the power-of-two
 * square equals FD Math, peaks identical on 15 of 15 pairs, sub-pixel 0.0000
 * px; pad equals FD Math on the field zero-padded to 4096 inside the search
 * range, 15 of 15. On a 2464 x 2056 frame the correlation took 190 ms against
 * FD Math's 375 on the 2048 square.
 *
 * HOW A MACRO REACHES IT (IJM Book of Laws, "Compiled speed from a macro, with nothing to
 * install"; the size gate does the same): compiled once per session with a
 * GroovyClassLoader (1.3's CorrelationLoad), one instance kept in ImageJ's
 * property store, then (FullFieldCorrelate)
 *     call("java.lang.System.setProperty", ARGS, "ref|mov|out|search|mode");
 *     r = call("ij.IJ.getProperty", "fluoromap.correlate.obj");
 * The arguments are cleared as they are read. Answers "OK|<w>|<h>|<ms>" or
 * "ERROR|<why>".
 *
 * @CompileStatic, and per-element loops through FloatBuffer, not subscripts: under
 * Groovy 4 a subscript is an INVOKEDYNAMIC (rulebook, Performance). After any
 * edit, check with ASM's Textifier that correlate holds none: 0
 * (Groovy 4.0.28), the class's other five being casts made once a call.
 */
import groovy.transform.CompileStatic
import ij.ImagePlus
import ij.WindowManager
import ij.process.FloatProcessor
import edu.emory.mathcs.jtransforms.fft.FloatFFT_2D
import java.nio.FloatBuffer

@CompileStatic
class ChannelAlignmentCorrelation {

	static final String ARGS = "fluoromap.correlate.args"
	private final Map<String, FloatFFT_2D> plans = new HashMap<String, FloatFFT_2D>()

	String toString() {
		String a = System.getProperty(ARGS)
		if (a == null) return "FluoroMAP correlation (no arguments set)"
		System.clearProperty(ARGS)
		try {
			String[] t = a.split("\\|")
			if (t.length != 5) return "ERROR|expected ref|mov|out|search|mode, got [" + a + "]"
			return correlate(t[0], t[1], t[2], Integer.parseInt(t[3].trim()), t[4].trim())
		} catch (Throwable e) {
			return "ERROR|" + e
		}
	}

	/* The smallest m >= n whose only prime factors are 2, 3 and 5. */
	static int fastSize(int n) {
		int m = Math.max(n, 1)
		while (true) {
			int r = m
			while (r % 2 == 0) r = (int) (r / 2)
			while (r % 3 == 0) r = (int) (r / 3)
			while (r % 5 == 0) r = (int) (r / 5)
			if (r == 1) return m
			m++
		}
	}

	private FloatFFT_2D plan(int rows, int cols) {
		String k = rows + "x" + cols
		FloatFFT_2D p = plans.get(k)
		if (p == null) {
			p = new FloatFFT_2D(rows, cols)
			plans.put(k, p)
		}
		return p
	}

	/* The image's 32-bit pixels, row by row, into the first rows*cols slots of a
	 * rows x 2cols array (JTransforms' realForwardFull layout); the rest stays 0. */
	private static float[] load(ImagePlus imp, int rows, int cols) {
		float[] src = (float[]) imp.getProcessor().getPixels()
		int w = imp.getWidth()
		int h = imp.getHeight()
		float[] a = new float[rows * 2 * cols]
		for (int y = 0; y < h; y++) System.arraycopy(src, y * w, a, y * cols, w)
		return a
	}

	String correlate(String refTitle, String movTitle, String outTitle, int search, String mode) {
		ImagePlus ref = WindowManager.getImage(refTitle)
		ImagePlus mov = WindowManager.getImage(movTitle)
		if (ref == null || mov == null) return "ERROR|no image titled " + (ref == null ? refTitle : movTitle)
		if (ref.getBitDepth() != 32 || mov.getBitDepth() != 32) return "ERROR|both images must be 32-bit"
		int w = ref.getWidth()
		int h = ref.getHeight()
		if (mov.getWidth() != w || mov.getHeight() != h) return "ERROR|the two images differ in size"
		int cols, rows
		if (mode == "circular") {
			cols = w
			rows = h
		} else if (mode == "pad") {
			cols = fastSize(w + search)
			rows = fastSize(h + search)
		} else {
			return "ERROR|mode must be circular or pad, got " + mode
		}
		long t0 = System.nanoTime()
		float[] a = load(ref, rows, cols)
		float[] b = load(mov, rows, cols)
		FloatFFT_2D fft = plan(rows, cols)
		fft.realForwardFull(a)
		fft.realForwardFull(b)
		// a <- a * conj(b), interleaved re, im
		FloatBuffer fa = FloatBuffer.wrap(a)
		FloatBuffer fb = FloatBuffer.wrap(b)
		int n = rows * cols
		for (int i = 0; i < n; i++) {
			int re = 2 * i
			float ar = fa.get(re)
			float ai = fa.get(re + 1)
			float br = fb.get(re)
			float bi = fb.get(re + 1)
			fa.put(re, ar * br + ai * bi)
			fa.put(re + 1, ai * br - ar * bi)
		}
		fft.complexInverse(a, true)
		// real part, centred: lag 0 at (floor(cols/2), floor(rows/2))
		float[] out = new float[n]
		FloatBuffer fo = FloatBuffer.wrap(out)
		int cx = (int) (cols / 2)
		int cy = (int) (rows / 2)
		for (int y = 0; y < rows; y++) {
			int oy = (y + cy) % rows
			for (int x = 0; x < cols; x++) {
				int ox = (x + cx) % cols
				fo.put(oy * cols + ox, fa.get(2 * (y * cols + x)))
			}
		}
		long ms = (long) ((System.nanoTime() - t0) / 1000000L)
		new ImagePlus(outTitle, new FloatProcessor(cols, rows, out)).show()
		return "OK|" + cols + "|" + rows + "|" + ms
	}
}
