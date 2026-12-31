// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// IMAGE METADATA - what an image's file states about how it was sampled:
// the pixel size, the objective NA, the microscope
// (widefield, confocal or spinning disk), and each channel's name,
// emission and excitation. One reader for
// the Resampling calculator's Read image metadata and for the verdict the run
// writes into the details, so the two never differ. It also reads what the
// many-images acquisition check compares (Image agreement.js): each
// channel's filter cube, exposure, light level, detector gain and offset,
// pinhole and light source wavelength, in read()'s acq.
//
// Loaded from the root the launcher passes and evaluated with one call
// appended, as every shared script is: eval(fileText + "\nImageMetadata;").
// ES5 for both engines (the Rhino 1.7.14 and Nashorn intersection): var only,
// Packages.* names, no regular expression over a whole text (Info is read
// line by line: one whole-text expression over a 4.7 MB Info took 20 s on
// Nashorn). Pure ASCII.
//
// HOW A FILE IS READ
//   1. A source file (anything but an ImageJ TIFF): Bio-Formats, header only,
//      metadata filtered as ImageJ's importer filters it. The key table is the
//      global metadata with the series' over it, as Info holds them. OME's
//      values come from the OME store; the objective through the image's
//      ObjectiveSettings link (Image agreement.js).
//   2. An ImageJ TIFF (.tif or .tiff whose first IFD's description starts
//      ImageJ=, read with TiffDecoder alone; an .ome.tif or .ome.tiff is an
//      OME-TIFF and goes by 1, as InventedScale leaves it to Bio-Formats,
//      since Micro-Manager writes an ImageJ description beside its OME-XML
//      whose resolution is no scale): its own Info, parsed into keys, with
//      the rules of the format its Location = line's extension names. The
//      file Location names is never opened: the Info is the workaround for
//      metadata held as text nothing reads natively.
//      The pixel size is the TIFF's own ImageJ calibration, cross-checked
//      against the Info's, and the channel count is the description's
//      channels=.
//   3. Anything neither states is not stated.
//
// THE RULES are those of a survey of the metadata keys real files carry, for the
// fifteen categories this reader needs: pixel_x, pixel_y, objective_model,
// objective_na, emission, excitation, modality, channel_name, and
// filter_cube, exposure, attenuation, detector_gain, detector_offset,
// pinhole, light_wavelength. Exact keys only.
// A per-channel list only with one entry per channel numbered 1 to N. The CZI
// objective through ObjectiveRef, never the turret list. The CZI channel Id
// guard (Channel:0 .. Channel:N-1) and its ContrastMethod placement. ND2
// channels from the plane blocks, never "#n". Each format's units. Zero or
// below is not stated.
//
// WHERE TWO SOURCES DIFFER (OME and a vendor key, or the ImageJ calibration
// and the file) by more than validate.py's eq (relative 1e-3) the field is
// not stated and a conflict names both values. Neither is used silently.
//
// FluoroMAP's handling, ported: InventedScale (1 Setup.ijm), Bio-Formats' 1 x
// 1 with no unit is no scale; Microscope type.js, any sectioned channel makes
// the image confocal; Image kind.js's nameAgrees.
//
// SPINNING DISK: a
// confocal image is a spinning disk's when every sectioned mode the file
// states is one, OME's SpinningDiskConfocal or "spinning disk" in a vendor's
// mode key (a CZI channel's AcquisitionMode, an ND2 plane's Modality).
// Slit-scan, swept-field and the other sectioned modes stay Confocal, and so
// does a file stating a laser scanning channel beside a spinning disk one.
// The rules class a spinning disk Sectioned: which sectioned mode it is rides beside the fifteen categories, so
// the rules are unchanged. Each microscope's sampling rule is set in one
// place, SAMPLING_RULE. A LIGHT SHEET, OME's SPIM, reads
// Widefield, whose rule it takes. nameAgrees refuses a
// channel name without a number, so Image kind.js would drop every stated
// emission of a "DAPI", "AF488" or "CH3" channel. It is applied where its
// purpose lies: an emission OME alone states while the file's own CZI
// channel list fails the Id guard, the case of ZEN's unmixed channels, whose
// emission is a raw lambda band's by position.
//
// THE CALLS
//   ImageMetadata.read(path, series)  never throws:
//     { ok, why, route, file, source, format, series, seriesCount, channels,
//       pixel: {value, note}, na: {value, note, model},
//       modality: {value, note}, names: [..],
//       emission: [{value, note}, ..], excitation: [{value, note}, ..],
//       bright: [{value, light, note}, ..], conflicts: [..], acq }
//     route is "source" (a file Bio-Formats read), "info" (an ImageJ
//     TIFF's own Info) or "calibration only". source is the file whose keys
//     were read: the file itself, or the one an Info's Location names. A
//     value is a number (um for the pixel, nm for a wavelength), one of
//     MICROSCOPES ("Widefield", "Confocal" or "Spinning disk"), or null.
//     acq, the acquisition check's facts, a value or null each:
//       { px, py (um), objective, names[], excitation[], emission[],
//         lightWl[] (nm), cube[] (text), exposure[] (ms), light[]
//         (attenuation, 0 to 1), gain[], offset[], pinhole[] (um),
//         conflicts: [..] }
//     one entry per channel. OME and the vendor's key are combined as above,
//     except that the cube is the vendor's key alone, a CZI's exposure is its
//     own channel list's, and gain, offset and light keep 0 and below as
//     values. Its conflicts are its own, so 0.9's details are unchanged. On
//     the calibration only route every acq fact but the pixel size is null.
//     bright, each channel's type: value true for brightfield, by the
//     programs' own rule (BRIGHTFIELD below), light true when its light path
//     says so, not only its name, and a note saying why
//   ImageMetadata.verdict(pixel, na, modality, wavelengths, bright)  one
//     entry per channel, { needed, verdict, why, bright }: pixel <= the
//     microscope's wavelength / (factor NA), by SAMPLING_RULE (widefield and
//     spinning disk emission / (4 NA), confocal excitation / (8 NA)), and a
//     brightfield channel's by BRIGHT_FACTOR on every microscope. needed in um
//     or null, verdict ADEQUATE, UNDERSAMPLED or Not stated. Each argument
//     may be a value or a {value} field; wavelengths an array or one number;
//     bright optional, true or a {value} field per channel, none fluorescence
//   ImageMetadata.samplingRule(microscope)  { wave: "emission" or
//     "excitation", factor } for one of MICROSCOPES, or null
//   ImageMetadata.ruleWords()  the rules in words, for the run's record:
//     "emission / (4 x NA) for widefield and spinning disk, excitation /
//     (8 x NA) for confocal, and the wavelength of a brightfield channel's
//     light / (4 x NA)"
//   ImageMetadata.MICROSCOPES  the microscope types, the calculator's buttons
//   ImageMetadata.detailsRows(path, series, bright)  CSV text, a header and a
//     row per channel, every line ending in a line feed. bright, optional,
//     the run's brightfield channels as the programs hold them (",2,4,"),
//     taken in place of the file's own types
//   ImageMetadata.brightName(name)  true when a channel's name says
//     brightfield, by the programs' name rule
//   ImageMetadata.fromInfo(infoText, channelCount, format)  the rules'
//     answers on an Info text, for the checks: { format, pixel_x, ..,
//     channel_name }. format is CZI, ND2, OIB, OIF, LOF, LIF, LSM or ICS (an
//     extension or a path names one too); null with no rules for it. An
//     answer is null, { refused: why }, a list (null where a channel states
//     none), or { value, note } (an image fact, or a list placed by a rule
//     with a note)
//   ImageMetadata.keyTable(infoText)  the keys kept from an Info, a line each,
//     "key<tab>value", for the checks
//   ImageMetadata.formatOf(path)  the rules' format a file's extension names,
//     or ""

var ImageMetadata = (function () {
	var NOT = "not stated";
	// The sampling facts, then the acquisition check's
	var CATEGORIES = ["pixel_x", "pixel_y", "objective_model", "objective_na", "emission", "excitation", "modality", "channel_name",
		"filter_cube", "exposure", "attenuation", "detector_gain", "detector_offset", "pinhole", "light_wavelength"];
	var SECTIONED = ["LaserScanningConfocalMicroscopy", "SpinningDiskConfocal", "SlitScanConfocal", "SweptFieldConfocal",
		"MultiPhotonMicroscopy", "SecondHarmonicGenerationImaging", "StructuredIllumination", "STED"];
	// A light sheet (OME's SPIM) samples as widefield does: the sheet picks
	// the plane, and the objective and camera set the detail in x and y
	var WIDE = ["WideField", "BrightField", "SPIM"];
	// The microscope types, and each one's sampling rule: the wavelength it
	// takes and the factor on the NA, minimum sampling = wavelength / (factor
	// x NA). THE one place a rule is set. Spinning disk takes widefield's
	// emission / (4 x NA): its pinholes are fixed and wider
	// than a confocal's scanned spot needs. A light sheet reads as Widefield
	var MICROSCOPES = ["Widefield", "Confocal", "Spinning disk"];
	var SAMPLING_RULE = {
		"Widefield": { wave: "emission", factor: 4 },
		"Confocal": { wave: "excitation", factor: 8 },
		"Spinning disk": { wave: "emission", factor: 4 }
	};
	// BRIGHTFIELD needs special handling in the resampling calculator. A
	// channel is brightfield by the programs' own rule, ChannelMetadata's, so
	// the calculator calls brightfield what a run calls brightfield: its
	// illumination transmitted, its contrast method brightfield, DIC or phase,
	// or its name holding brightfield or bright field, or the word bf, dic,
	// trans, transmitted or transmission. Its rule is the wavelength of its
	// light / (BRIGHT_FACTOR x NA) on every microscope: transmitted light
	// passes no pinhole, and a brightfield image, DIC and phase too, is the
	// intensity of light the objective's aperture passed, which holds no
	// spatial frequency above 2 NA / wavelength whatever the condenser's NA.
	// So a confocal's transmitted-light channel takes widefield's factor, not
	// the confocal's 8. The wavelength is the one its microscope's rule takes:
	// the light reaching the camera on a widefield or spinning disk, the laser
	// line on a confocal, whose transmitted-light detector records the
	// laser's own light
	var BRIGHT_FACTOR = 4;
	// The verdict's words
	var ADEQUATE = "Adequate sampling, sub-pixel allowed";
	var UNDERSAMPLED = "Undersampled, whole-pixel recommended";
	var MICRO = String.fromCharCode(0xB5);
	var BS = String.fromCharCode(92);

	// ======================== Python's text, in JS ========================

	// Python's str.isspace, so strip and \s mean what rules.py meant
	var WS_CODES = [9, 10, 11, 12, 13, 28, 29, 30, 31, 32, 0x85, 0xA0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004,
		0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000];
	function isWs(c) {
		if (c <= 32) return (c >= 9 && c <= 13) || c >= 28;
		for (var i = 10; i < WS_CODES.length; i++) if (WS_CODES[i] == c) return true;
		return false;
	}
	function uesc(c) {
		var h = c.toString(16).toUpperCase();
		while (h.length < 4) h = "0" + h;
		return BS + "u" + h;
	}
	// The class [\s] of a Python pattern, as source text for RegExp
	var WSC = (function () {
		var s = "[";
		for (var i = 0; i < WS_CODES.length; i++) s += uesc(WS_CODES[i]);
		return s + "]";
	})();
	var PLANE = new RegExp("^" + WSC + "*Plane #([0-9]+):" + WSC + "*$");
	var EXW = new RegExp("ExW:" + WSC + "*([0-9]+(?:\\.[0-9]+)?);" + WSC + "*Power:" + WSC + "*([0-9.]+);" + WSC + "*(On|Off)");
	var EXPOSURE = new RegExp("Exposure:" + WSC + "*([0-9.]+)" + WSC + "*(ms|s|us|" + uesc(0xB5) + "s)");
	// rules.py's ND2 cube line, Python's . as [^\n] (a line here holds no line feed)
	var CUBE = new RegExp("^([\\s\\S]*FilterChanger\\(DM\\)|[\\s\\S]*Turret[^:]*\\)):" + WSC + "*([\\s\\S]*)$");
	var NUM = /[-+]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][-+]?[0-9]+)?/;
	var NA_RX = new RegExp("NA[:" + WSC.substring(1, WSC.length - 1) + "]*([0-9]*\\.[0-9]+)");
	var NA_SLASH = new RegExp("[0-9]+(?:\\.[0-9]+)?" + WSC + "*[xX]" + WSC + "*/" + WSC + "*([0-9]*\\.?[0-9]+)");
	var FLOAT_TEXT = /^[-+]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][-+]?[0-9]+)?$/;

	function strip(s) {
		var a = 0, b = s.length;
		while (a < b && isWs(s.charCodeAt(a))) a++;
		while (b > a && isWs(s.charCodeAt(b - 1))) b--;
		return s.substring(a, b);
	}
	function text(v) {
		if (v === null || v === undefined) return null;
		var s = strip("" + v);
		return s === "" ? null : s;
	}
	function num(v) {
		if (v === null || v === undefined) return null;
		var m = NUM.exec("" + v);
		if (m === null) return null;
		var x = Number(m[0]);
		return isNaN(x) ? null : x;
	}
	// Python's float() of a whole text: throws as it does
	function pyFloat(s) {
		var t = strip("" + s);
		var low = t.toLowerCase().replace(/^[-+]/, "");
		if (low == "inf" || low == "infinity" || low == "nan") return t.charAt(0) == "-" ? -Infinity : (low == "nan" ? NaN : Infinity);
		if (!FLOAT_TEXT.test(t)) throw "could not convert string to float: " + t;
		return Number(t);
	}
	function pos(v) {
		var x = num(v);
		return (x !== null && x > 0) ? x : null;
	}
	function mUm(v) {
		var x = num(v);
		return x === null ? null : x * 1e6;
	}
	// rules.py's ns_ms and nm_um
	function nsMs(v) {
		var x = num(v);
		return x === null ? null : x / 1e6;
	}
	function nmUm(v) {
		var x = num(v);
		return x === null ? null : x / 1e3;
	}
	// Python's truth of a number or None: not None and not zero
	function truthy(x) { return x !== null && x !== undefined && x !== 0; }
	// Python's round(x, 6), as toFixed rounds the exact binary value (a tie,
	// which needs x a multiple of 1/128 or the like, goes up where Python's
	// goes to even)
	function round6(x) { return Number(x.toFixed(6)); }
	function nC_of(nC, v) {
		var out = [];
		for (var c = 0; c < nC; c++) out.push(v);
		return out;
	}
	function nonNull(list) {
		for (var i = 0; i < list.length; i++) if (list[i] !== null) return true;
		return false;
	}
	function isArray(v) { return Object.prototype.toString.call(v) === "[object Array]"; }
	function refused(why) { return { refused: "" + why }; }
	function isRefused(v) { return v !== null && typeof v === "object" && !isArray(v) && v.refused !== undefined; }
	function isFact(v) { return v !== null && typeof v === "object" && !isArray(v) && v.refused === undefined && v.value !== undefined; }
	function wrap(v, note) {
		if (v === null || v === undefined) return null;
		if (isRefused(v)) return v;
		return { value: v, note: note };
	}
	function startsWith(s, p) { return s.length >= p.length && s.substring(0, p.length) == p; }
	function endsWith(s, p) { return s.length >= p.length && s.substring(s.length - p.length) == p; }
	function rxEscape(s) { return ("" + s).replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&"); }

	// ============================ the key table ============================

	// THE TABLE IS HELD IN JAVA MAPS, not script objects: on Nashorn 15.6 a
	// script object past 511 keys, built again with the same keys and each one
	// read before it is set, finds keys not yet set and reads another key's
	// value. A Leica Info keeps up to 700 keys here,
	// and the acquisition check reads 20 images in one engine. Rhino is not
	// affected. d (key to value), parts and lists are maps. sorted is keyed by
	// the bases the rules ask for, a few dozen, and core by Bio-Formats' own
	// core keys, set once each, so both stay script objects
	function jmap() { return new Packages.java.util.HashMap(); }
	function table() { return { order: [], d: jmap(), lists: null, listItems: null, sorted: {}, images: null, planes: undefined, core: {} }; }
	function kget(K, k) {
		var v = K.d.get("" + k);
		return (v === null || v === undefined) ? null : "" + v;
	}
	function khas(K, k) { return K.d.containsKey("" + k); }

	// An Info text as ImageJ holds it (validate.py's parse_info): a line with
	// " = " starts a key, a line without continues the value above. Bio-Formats'
	// own core keys (a leading space) go to K.core, stripped, outside the
	// vendor's table
	function parseInfo(t) {
		var K = table();
		var lines = ("" + t).split("\n");
		// last: the key a continuation line belongs to, "" when that key is
		// one no rule reads (or a core key, kept in K.core)
		// parts: a key's value with its continuation lines, by key
		var last = null, parts = jmap();
		for (var i = 0; i < lines.length; i++) {
			var line = lines[i];
			var e = line.length;
			while (e > 0 && line.charAt(e - 1) == "\r") e--;
			if (e < line.length) line = line.substring(0, e);
			var at = line.indexOf(" = ");
			if (at > 0) {
				var k = "" + line.substring(0, at);
				if (k.charAt(0) == " ") {
					K.core[strip(k)] = line.substring(at + 3);
					last = "";
				} else if (wanted(k)) {
					last = k;
					if (!K.d.containsKey(k)) K.order.push(k);
					K.d.put(k, "" + line.substring(at + 3));
					parts.remove(k);
				} else last = "";
			} else if (last !== null && last !== "") {
				var sb = parts.get(last);
				if (sb === null || sb === undefined) {
					sb = new Packages.java.lang.StringBuilder("" + K.d.get(last));
					parts.put(last, sb);
				}
				sb.append("\n");
				sb.append("" + line);
			}
		}
		for (var j = 0; j < K.order.length; j++) {
			var pk = parts.get(K.order[j]);
			if (pk !== null && pk !== undefined) K.d.put(K.order[j], "" + pk.toString());
		}
		return K;
	}

	// A reader's global metadata with the series' over it, in Info's order
	function tableOf(g, s) {
		var K = table();
		var tm = new Packages.java.util.TreeMap();
		if (g != null) tm.putAll(g);
		if (s != null) tm.putAll(s);
		var J = Packages.java.util.Objects;
		var it = tm.entrySet().iterator();
		while (it.hasNext()) {
			var e = it.next();
			var k = "" + e.getKey();
			if (!wanted(k)) continue;
			K.order.push(k);
			K.d.put(k, "" + J.toString(e.getValue()));
		}
		return K;
	}

	// THE KEYS THE RULES READ: exact keys, the bases of numbered lists, and
	// three prefixes (ND2's TextInfoItem, OIB's [Channel n Parameters], every
	// Leica key). Every other key is passed over as a table is built, which
	// keeps a 4.7 MB Info quick in Nashorn and changes no answer, since no rule
	// reads it. A rule that reads a new key adds it here
	var WANTED = (function () {
		var names = ["Location",
			"Scaling|Distance|Id", "Scaling|Distance|Value", "Information|Image|ObjectiveRef|Id",
			"Information|Instrument|Objective|Id", "Information|Instrument|Objective|Manufacturer|Model",
			"Information|Instrument|Objective|LensNA", "Information|Image|Channel|Id", "Information|Image|Channel|EmissionWavelength",
			"Information|Image|Channel|ExcitationWavelength", "Information|Image|Channel|AcquisitionMode",
			"Information|Image|Channel|Name", "Information|Image|Channel|ContrastMethod",
			"Information|Image|Channel|Reflector", "Information|Image|Channel|ExposureTime", "Information|Image|Channel|Intensity",
			"Information|Image|Channel|Attenuation", "Information|Image|Channel|Gain", "Information|Image|Channel|Offset",
			"Information|Image|Channel|PinholeSize", "Information|Image|Channel|IlluminationWavelength|SinglePeak",
			"dCalibration", "wsObjectiveName", "sObjective", "dObjectiveNA", "Numerical Aperture", "dPinholeDiameter",
			"ObjectiveLens Name", "ObjectiveLens NAValue", "Observation Mode", "PinholeDiameter",
			"VoxelSizeX", "VoxelSizeY", "Recording Objective", "ChannelName", "DetectionChannel Pinhole Diameter",
			"DetectionChannel Detector Gain", "layout order", "parameter scale", "parameter units"];
		var W = {};
		for (var i = 0; i < names.length; i++) W["=" + names[i]] = true;
		return W;
	})();
	var PREFIXES = ["TextInfoItem", "[Channel ", "Image"];
	function digitsOnly(s) {
		if (s.length == 0) return false;
		for (var c = 0; c < s.length; c++) {
			var ch = s.charCodeAt(c);
			if (ch < 48 || ch > 57) return false;
		}
		return true;
	}
	function wanted(k) {
		for (var p = 0; p < PREFIXES.length; p++) if (startsWith(k, PREFIXES[p])) return true;
		if (WANTED["=" + k] === true) return true;
		var at = k.lastIndexOf(" #");
		return at >= 0 && digitsOnly(k.substring(at + 2)) && WANTED["=" + k.substring(0, at)] === true;
	}

	// The key table an Info text makes, a line per kept key ("key\tvalue"),
	// for the checks: built again in one engine it comes back the same
	function keyTable(t) {
		var K = parseInfo(t);
		var out = [];
		for (var i = 0; i < K.order.length; i++) out.push(K.order[i] + "\t" + kget(K, K.order[i]));
		return out.join("\n");
	}

	// rules.py's Keys.lists: "key #n" indexed once, by base
	// lists maps a base to its place in listItems, as text
	function indexLists(K) {
		var L = jmap(), items = [];
		for (var i = 0; i < K.order.length; i++) {
			var k = K.order[i];
			var at = k.lastIndexOf(" #");
			if (at < 0) continue;
			var digits = k.substring(at + 2);
			if (!digitsOnly(digits)) continue;
			var base = "" + k.substring(0, at);
			var p = L.get(base);
			if (p === null || p === undefined) {
				p = "" + items.length;
				L.put(base, p);
				items.push([]);
			}
			items[parseInt("" + p, 10)].push([parseInt(digits, 10), digits, kget(K, k)]);
		}
		K.lists = L;
		K.listItems = items;
	}
	// Keys.listed: { vals in occurrence order, how: numbered, gap, bare or absent }
	function listed(K, base) {
		if (K.sorted["=" + base] !== undefined) return K.sorted["=" + base];
		if (K.lists === null) indexLists(K);
		var out;
		var pl = K.lists.get("" + base);
		var items = (pl === null || pl === undefined) ? undefined : K.listItems[parseInt("" + pl, 10)];
		if (items !== undefined) {
			items = items.slice(0);
			items.sort(function (a, b) {
				if (a[0] != b[0]) return a[0] - b[0];
				if (a[1] != b[1]) return a[1] < b[1] ? -1 : 1;
				if (a[2] != b[2]) return a[2] < b[2] ? -1 : 1;
				return 0;
			});
			var vals = [], numbered = true;
			for (var i = 0; i < items.length; i++) {
				vals.push(items[i][2]);
				if (items[i][0] != i + 1) numbered = false;
			}
			out = { vals: vals, how: numbered ? "numbered" : "gap" };
		} else if (khas(K, base)) out = { vals: [kget(K, base)], how: "bare" };
		else out = { vals: null, how: "absent" };
		K.sorted["=" + base] = out;
		return out;
	}
	function first(K, names) {
		for (var i = 0; i < names.length; i++) {
			var v = kget(K, names[i]);
			if (v !== null && strip("" + v) !== "") return v;
		}
		return null;
	}
	// Keys.match over the keys starting "Image", the only ones Leica's
	// patterns can match
	function matchImage(K, rx) {
		if (K.images === null) {
			K.images = [];
			for (var i = 0; i < K.order.length; i++) if (startsWith(K.order[i], "Image")) K.images.push(K.order[i]);
		}
		var hits = [];
		for (var j = 0; j < K.images.length; j++) {
			if (rx.test(K.images[j])) hits.push([K.images[j], kget(K, K.images[j])]);
		}
		return hits;
	}

	// ============================ the rules ============================

	function perChannel(K, base, nC, conv) {
		var L = listed(K, base);
		if (L.vals === null) return null;
		if (L.vals.length != nC) return refused(L.vals.length + " values for " + nC + " channels (" + base + ")");
		if (L.how == "gap") return refused("numbering has gaps (" + base + ")");
		var out = [];
		for (var i = 0; i < L.vals.length; i++) out.push(conv(L.vals[i]));
		return out;
	}

	function modalityClass(v) {
		if (v === null || v === undefined) return null;
		var s = strip("" + v);
		if (SECTIONED.indexOf(s) >= 0) return "Sectioned";
		if (WIDE.indexOf(s) >= 0) return "Widefield";
		if (/confocal|spinning disk/i.test(s)) return "Sectioned";
		if (/widefield|wide-field|wide field/i.test(s)) return "Widefield";
		return s;
	}
	// Which sectioned mode a mode key names: "Spinning disk" for OME's
	// SpinningDiskConfocal or any "spinning disk", "Other" for every other
	// value. Beside modalityClass, which classes both Sectioned
	function spinningClass(v) {
		if (v === null || v === undefined) return null;
		var s = strip("" + v);
		return (s == "SpinningDiskConfocal" || /spinning\s*disk/i.test(s)) ? "Spinning disk" : "Other";
	}

	function naFromModel(model) {
		if (!model) return null;
		var m = NA_RX.exec(model);
		if (m !== null) return pyFloat(m[1]);
		m = NA_SLASH.exec(model);
		if (m !== null) return pyFloat(m[1]);
		return null;
	}

	// ---- CZI ----
	function cziAxis(K, axis) {
		var ids = listed(K, "Scaling|Distance|Id").vals, vals = listed(K, "Scaling|Distance|Value").vals;
		if (ids === null || vals === null || ids.length != vals.length) return null;
		for (var i = 0; i < ids.length; i++) {
			if (strip("" + ids[i]) == axis) {
				var x = mUm(vals[i]);
				return x ? { value: x, note: "Scaling|Distance|Value at Id " + axis + ", metres" } : null;
			}
		}
		return null;
	}
	function cziObjective(K, field) {
		var ref = text(kget(K, "Information|Image|ObjectiveRef|Id"));
		var ids = listed(K, "Information|Instrument|Objective|Id").vals;
		if (ref === null || ids === null) return null;
		var vals = listed(K, "Information|Instrument|Objective|" + field).vals;
		if (vals === null) return null;
		if (vals.length != ids.length) return refused(vals.length + " " + field + " for " + ids.length + " objectives");
		for (var i = 0; i < ids.length; i++) if (text(ids[i]) == ref) return vals[i];
		return null;
	}
	function cziObj(field, conv) {
		return function (K, nC) {
			var v = cziObjective(K, field);
			if (isRefused(v)) return v;
			return wrap(conv(v), "Information|Instrument|Objective|" + field + " at Information|Image|ObjectiveRef|Id");
		};
	}
	function cziIdsAreTheImage(K, nC) {
		var ids = listed(K, "Information|Image|Channel|Id").vals;
		if (ids === null) return true;
		if (ids.length != nC) return false;
		for (var i = 0; i < nC; i++) if (text(ids[i]) != "Channel:" + i) return false;
		return true;
	}
	function cziChannel(base, conv, fill) {
		var full = "Information|Image|Channel|" + base;
		return function (K, nC) {
			var L = listed(K, full);
			if (L.vals === null) return null;
			if (!cziIdsAreTheImage(K, nC)) return refused("Information|Image|Channel|Id is not Channel:0.." + (nC - 1));
			var v = perChannel(K, full, nC, conv);
			if (fill && isRefused(v) && (L.how == "numbered" || L.how == "bare") && L.vals.length < nC) {
				var cm = listed(K, "Information|Image|Channel|ContrastMethod");
				if (cm.vals !== null && cm.vals.length == nC && (cm.how == "numbered" || cm.how == "bare")) {
					var fl = [];
					for (var i = 0; i < cm.vals.length; i++) if (text(cm.vals[i]) == "Fluorescence") fl.push(i);
					if (fl.length == L.vals.length) {
						var out = [];
						for (var c = 0; c < nC; c++) out.push(null);
						for (var j = 0; j < fl.length; j++) out[fl[j]] = conv(L.vals[j]);
						return { value: out, note: "placed on the ContrastMethod Fluorescence channels" };
					}
				}
			}
			return v;
		};
	}

	// ---- ND2 ----
	var ND2_STOPS = ["Z Stack Loop", "Time Loop", "XY Positions", "Time Schedule", "Large Image"];
	// The plane blocks of NIS-Elements' text description, line by line: the
	// first TextInfoItem whose text holds "Plane #1:", split at "Plane #n:"
	// lines, each block cut at a loop heading
	function nd2Planes(K) {
		if (K.planes !== undefined) return K.planes;
		var src = null;
		for (var i = 0; i < K.order.length; i++) {
			if (!startsWith(K.order[i], "TextInfoItem")) continue;
			var v = "" + kget(K, K.order[i]);
			if (v.indexOf("Plane #1:") >= 0) { src = v; break; }
		}
		if (src === null) { K.planes = null; return null; }
		var lines = src.split("\r\n").join("\n").split("\r").join("\n").split("\n");
		var out = [], cur = null, cut = false;
		for (var j = 0; j < lines.length; j++) {
			var line = lines[j];
			var hm = PLANE.exec(line);
			if (hm !== null) {
				cur = { _n: parseInt(hm[1], 10) };
				out.push(cur);
				cut = false;
				continue;
			}
			if (cur === null || cut) continue;
			for (var q = 0; q < ND2_STOPS.length; q++) if (startsWith(line, ND2_STOPS[q])) cut = true;
			if (cut) continue;
			var s = strip(line);
			if (startsWith(s, "Name:") && cur.Name === undefined) cur.Name = strip(s.substring(5));
			if (startsWith(s, "Modality:")) cur.Modality = strip(s.substring(9));
			var em = EXPOSURE.exec(s);
			if (em !== null && cur.Exposure === undefined) {
				var unit = em[2] == "ms" ? 1 : (em[2] == "s" ? 1e3 : 1e-3);
				cur.Exposure = pyFloat(em[1]) * unit;
			}
			var m = EXW.exec(s);
			if (m !== null && m[3] == "On") {
				if (cur.ExW === undefined) cur.ExW = [];
				cur.ExW.push(pyFloat(m[1]));
				pyFloat(m[2]);
			}
			var dm = CUBE.exec(s);
			if (dm !== null) {
				if (cur.Cube === undefined) cur.Cube = [];
				cur.Cube.push(strip(dm[1]) + ": " + strip(dm[2]));
			}
		}
		K.planes = out;
		return out;
	}
	function nd2PlaneField(field, conv) {
		return function (K, nC) {
			var P = nd2Planes(K);
			if (P === null) return null;
			if (P.length != nC) return refused(P.length + " plane blocks for " + nC + " channels");
			var vals = [];
			for (var i = 0; i < P.length; i++) vals.push(P[i][field] !== undefined ? conv(P[i][field]) : null);
			return nonNull(vals) ? vals : null;
		};
	}
	function same(v) { return v; }
	function oneExW(v) { return v.length == 1 ? v[0] : null; }

	// ---- OIB / OIF ----
	function oibChannel(field, conv) {
		return function (K, nC) {
			var vals = [];
			for (var c = 0; c < nC; c++) {
				var v = kget(K, "[Channel " + (c + 1) + " Parameters] " + field);
				vals.push(v !== null ? conv(v) : null);
			}
			return nonNull(vals) ? vals : null;
		};
	}
	function oibOnOff(v) {
		var t = text(v);
		return t == "ON" ? "Sectioned" : (t == "OFF" ? "Widefield" : null);
	}
	function oibModality(K, nC) {
		var vals = oibChannel("Confocal", oibOnOff)(K, nC);
		if (vals === null && text(kget(K, "Observation Mode")) == "LSM") {
			var out = [];
			for (var c = 0; c < nC; c++) out.push("Sectioned");
			return out;
		}
		return vals;
	}

	// ---- Leica LOF and LIF ----
	function leicaKey(K, leaf) {
		var pats = [new RegExp("^Image( #0)?\\|LDM_Block_Sequential( #[0-9]+)?\\|ATLConfocalSettingDefinition( #0)?\\|" + rxEscape(leaf) + "$"),
			new RegExp("^Image( #0)?\\|ATLConfocalSettingDefinition( #0)?\\|" + rxEscape(leaf) + "$")];
		for (var p = 0; p < pats.length; p++) {
			var hits = matchImage(K, pats[p]);
			if (hits.length > 0) {
				hits.sort(function (a, b) { return a[0] < b[0] ? -1 : (a[0] > b[0] ? 1 : 0); });
				return [hits[0][1], hits[0][0]];
			}
		}
		return [null, null];
	}
	var LEICA_DIM = /^Image( #0)?\|DimensionDescription( #[0-9]+)?\|DimID$/;
	function leicaDim(K, dimid) {
		var out = null;
		var hits = matchImage(K, LEICA_DIM);
		for (var i = 0; i < hits.length; i++) {
			if (text(hits[i][1]) != "" + dimid) continue;
			var pre = hits[i][0].substring(0, hits[i][0].length - "DimID".length);
			var L = kget(K, pre + "Length"), N = kget(K, pre + "NumberOfElements"), U = kget(K, pre + "Unit");
			if (L !== null && N !== null && num(N) && num(N) > 1 && text(U) == "m") {
				if (num(L) === null) throw "unsupported operand type(s) for *: 'NoneType' and 'float'";
				out = num(L) * 1e6 / (num(N) - 1);
			}
		}
		return out;
	}
	function leicaSectioned(K, nC) {
		if (leicaKey(K, "Pinhole")[0] === null) return null;
		var out = [];
		for (var c = 0; c < nC; c++) out.push("Sectioned");
		return out;
	}

	// ---- ICS ----
	function icsScale(name) {
		return function (K, nC) {
			var order = text(kget(K, "layout order"));
			var sc = text(kget(K, "parameter scale"));
			var units = text(kget(K, "parameter units"));
			if (!order || !sc) return null;
			var o = order.split(new RegExp(WSC + "+")), s = sc.split(new RegExp(WSC + "+"));
			var u = units ? units.split(new RegExp(WSC + "+")) : [];
			var j = o.indexOf(name);
			if (j < 0) return null;
			if (j >= s.length) return null;
			if (u.length > 0 && j < u.length && u[j] != "micrometers" && u[j] != "um" && u[j] != MICRO + "m") return null;
			return { value: pyFloat(s[j]), note: "parameter scale, micrometers" };
		};
	}

	// ---- LSM ----
	function lsmSectioned(K, nC) {
		if (!pos(kget(K, "DetectionChannel Pinhole Diameter"))) return null;
		var out = [];
		for (var c = 0; c < nC; c++) out.push("Sectioned");
		return out;
	}
	// One detection channel's value, on channel 0 alone (rules.py's
	// lsm_one_detector)
	function lsmOneDetector(key, conv) {
		return function (K, nC) {
			var L = listed(K, key);
			if (L.vals === null) return null;
			if (L.how != "bare") return refused(L.vals.length + " detection channels (" + key + ")");
			var out = [conv(L.vals[0])];
			for (var c = 1; c < nC; c++) out.push(null);
			return { value: out, note: key + ", the one detection channel, on channel 0" };
		};
	}

	// ---- the acquisition check's rules, rules.py's ----
	function cziAttenuation(K, nC) {
		var a = cziChannel("Intensity", function (v) { return num(v) === null ? null : round6(1 - num(v) / 100.0); }, false)(K, nC);
		if (a !== null) return a;
		return cziChannel("Attenuation", num, false)(K, nC);
	}
	function nd2Cube(p) { return (p !== undefined && p !== null && p.length > 0) ? p.join(" | ") : null; }
	function nd2Pinhole(K, nC) {
		var v = pos(kget(K, "dPinholeDiameter"));
		return truthy(v) ? nC_of(nC, v) : null;
	}
	function oibPinhole(K, nC) {
		var v = nmUm(kget(K, "PinholeDiameter"));
		return truthy(v) ? nC_of(nC, v) : null;
	}
	function leicaPinhole(K, nC) {
		var x = mUm(leicaKey(K, "Pinhole")[0]);
		return truthy(x) ? nC_of(nC, x) : null;
	}

	var RULES = {
		CZI: {
			pixel_x: function (K, nC) { return cziAxis(K, "X"); },
			pixel_y: function (K, nC) { return cziAxis(K, "Y"); },
			objective_model: cziObj("Manufacturer|Model", text),
			objective_na: cziObj("LensNA", num),
			emission: cziChannel("EmissionWavelength", pos, true),
			excitation: cziChannel("ExcitationWavelength", pos, true),
			modality: cziChannel("AcquisitionMode", modalityClass, false),
			channel_name: cziChannel("Name", text, false),
			filter_cube: cziChannel("Reflector", text, false),
			exposure: cziChannel("ExposureTime", nsMs, false),
			attenuation: cziAttenuation,
			detector_gain: cziChannel("Gain", num, false),
			detector_offset: cziChannel("Offset", num, false),
			pinhole: cziChannel("PinholeSize", pos, false),
			light_wavelength: cziChannel("IlluminationWavelength|SinglePeak", pos, true)
		},
		ND2: {
			pixel_x: function (K, nC) { return wrap(pos(kget(K, "dCalibration")), "dCalibration, " + MICRO + "m"); },
			pixel_y: function (K, nC) { return wrap(pos(kget(K, "dCalibration")), "dCalibration, " + MICRO + "m (square pixels)"); },
			objective_model: function (K, nC) { return wrap(text(first(K, ["wsObjectiveName", "sObjective"])), "wsObjectiveName"); },
			objective_na: function (K, nC) { return wrap(pos(first(K, ["dObjectiveNA", "Numerical Aperture"])), "dObjectiveNA"); },
			channel_name: nd2PlaneField("Name", same),
			modality: nd2PlaneField("Modality", modalityClass),
			excitation: nd2PlaneField("ExW", oneExW),
			exposure: nd2PlaneField("Exposure", same),
			light_wavelength: nd2PlaneField("ExW", oneExW),
			filter_cube: nd2PlaneField("Cube", nd2Cube),
			pinhole: nd2Pinhole
		},
		OIB: {
			objective_model: function (K, nC) { return wrap(text(kget(K, "ObjectiveLens Name")), "ObjectiveLens Name"); },
			objective_na: function (K, nC) { return wrap(pos(kget(K, "ObjectiveLens NAValue")), "ObjectiveLens NAValue"); },
			channel_name: oibChannel("CH Name", text),
			emission: oibChannel("EmissionWavelength", pos),
			excitation: oibChannel("ExcitationWavelength", pos),
			modality: oibModality,
			detector_gain: oibChannel("AnalogPMTGain", num),
			detector_offset: oibChannel("AnalogPMTOffset", num),
			light_wavelength: oibChannel("ExcitationWavelength", pos),
			filter_cube: oibChannel("ExcitationDM Name", text),
			pinhole: oibPinhole
		},
		LEICA: {
			pixel_x: function (K, nC) { return wrap(leicaDim(K, 1), "DimensionDescription DimID 1, Length/(N-1), m"); },
			pixel_y: function (K, nC) { return wrap(leicaDim(K, 2), "DimensionDescription DimID 2, Length/(N-1), m"); },
			objective_model: function (K, nC) { return wrap(text(leicaKey(K, "ObjectiveName")[0]), "ATLConfocalSettingDefinition|ObjectiveName"); },
			objective_na: function (K, nC) { return wrap(pos(leicaKey(K, "NumericalAperture")[0]), "ATLConfocalSettingDefinition|NumericalAperture"); },
			modality: leicaSectioned,
			pinhole: leicaPinhole
		},
		LSM: {
			pixel_x: function (K, nC) { return wrap(pos(kget(K, "VoxelSizeX")), "VoxelSizeX, " + MICRO + "m"); },
			pixel_y: function (K, nC) { return wrap(pos(kget(K, "VoxelSizeY")), "VoxelSizeY, " + MICRO + "m"); },
			objective_model: function (K, nC) { return wrap(text(kget(K, "Recording Objective")), "Recording Objective"); },
			objective_na: function (K, nC) { return wrap(naFromModel(text(kget(K, "Recording Objective"))), "parsed from Recording Objective"); },
			channel_name: function (K, nC) { return perChannel(K, "ChannelName", nC, text); },
			modality: lsmSectioned,
			pinhole: lsmOneDetector("DetectionChannel Pinhole Diameter", pos),
			detector_gain: lsmOneDetector("DetectionChannel Detector Gain", num)
		},
		ICS: { pixel_x: icsScale("x"), pixel_y: icsScale("y") }
	};
	var TABLE_OF = { CZI: "CZI", ND2: "ND2", OIB: "OIB", OIF: "OIB", LOF: "LEICA", LIF: "LEICA", LSM: "LSM", ICS: "ICS" };

	// Where each channel rule reads, for the field's note
	var CHANNEL_NOTE = {
		CZI: { emission: "Information|Image|Channel|EmissionWavelength", excitation: "Information|Image|Channel|ExcitationWavelength",
			modality: "Information|Image|Channel|AcquisitionMode", channel_name: "Information|Image|Channel|Name" },
		ND2: { excitation: "the plane block's ExW", modality: "the plane block's Modality", channel_name: "the plane block's Name" },
		OIB: { emission: "[Channel n Parameters] EmissionWavelength", excitation: "[Channel n Parameters] ExcitationWavelength",
			modality: "[Channel n Parameters] Confocal", channel_name: "[Channel n Parameters] CH Name" },
		LEICA: { modality: "a confocal pinhole stated" },
		LSM: { modality: "a confocal pinhole stated", channel_name: "ChannelName" },
		ICS: {}
	};

	// The rules' format a path, an extension or a format's name names, or ""
	function formatOf(p) {
		var s = ("" + (p == null ? "" : p)).replace(/\\/g, "/");
		s = s.substring(s.lastIndexOf("/") + 1);
		var at = s.lastIndexOf(".");
		var up = (at >= 0 ? s.substring(at + 1) : s).toUpperCase();
		return TABLE_OF[up] !== undefined ? up : "";
	}

	function runRule(fmt, cat, K, nC) {
		var T = TABLE_OF[fmt] ? RULES[TABLE_OF[fmt]] : null;
		if (T === null || T[cat] === undefined) return null;
		try {
			return T[cat](K, nC);
		} catch (e) {
			// rules.py's harness reads a rule that throws as refused
			return refused("rule error " + ("" + e).substring(0, 80));
		}
	}
	// Which sectioned mode each channel's mode key names, from the same
	// keys as the modality rule, for the formats whose keys name one. Not one
	// of the fifteen categories: answers() keeps it as spinning
	var SPINNING_RULES = {
		CZI: cziChannel("AcquisitionMode", spinningClass, false),
		ND2: nd2PlaneField("Modality", spinningClass)
	};
	function spinningAnswer(fmt, K, nC) {
		var R = TABLE_OF[fmt] ? SPINNING_RULES[TABLE_OF[fmt]] : undefined;
		if (R === undefined) return null;
		try {
			return R(K, nC);
		} catch (e) { return null; }
	}
	function answers(K, nC, fmt) {
		var A = { format: TABLE_OF[fmt] ? fmt : null };
		for (var i = 0; i < CATEGORIES.length; i++) A[CATEGORIES[i]] = A.format === null ? null : runRule(fmt, CATEGORIES[i], K, nC);
		A.spinning = A.format === null ? null : spinningAnswer(fmt, K, nC);
		return A;
	}

	function fromInfo(infoText, channelCount, format) {
		var K = parseInfo(infoText == null ? "" : infoText);
		var n = parseInt(channelCount, 10);
		if (isNaN(n) || n < 1) n = 1;
		return answers(K, n, formatOf(format));
	}

	// ============================ OME, through Bio-Formats ============================

	function get(f) {
		try {
			var v = f();
			return (v === undefined) ? null : v;
		} catch (e) { return null; }
	}
	function qty(q, unit) {
		if (q === null) return null;
		try {
			var v = q.value(unit);
			if (v === null || v === undefined) return null;
			var x = Number(v);
			return isNaN(x) ? null : x;
		} catch (e) { return null; }
	}
	function omeFacts(meta, im, reader) {
		var U = Packages.ome.units.UNITS;
		var O = { nC: 0, px: null, py: null, na: null, model: null, modes: [], names: [], em: [], ex: [],
			il: [], cm: [], lw: [], att: [], gain: [], off: [], pin: [], exp: [] };
		var nC = get(function () { return meta.getChannelCount(im); });
		nC = nC === null ? 0 : Number(nC);
		if (!(nC > 0)) {
			nC = get(function () { return reader.getSizeC(); });
			nC = nC === null ? 0 : Number(nC);
		}
		O.nC = nC;
		O.px = qty(get(function () { return meta.getPixelsPhysicalSizeX(im); }), U.MICROMETER);
		O.py = qty(get(function () { return meta.getPixelsPhysicalSizeY(im); }), U.MICROMETER);
		for (var c = 0; c < nC; c++) {
			var cc = c;
			O.names.push(text(get(function () { return meta.getChannelName(im, cc); })));
			O.em.push(qty(get(function () { return meta.getChannelEmissionWavelength(im, cc); }), U.NANOMETER));
			O.ex.push(qty(get(function () { return meta.getChannelExcitationWavelength(im, cc); }), U.NANOMETER));
			var mode = get(function () { return meta.getChannelAcquisitionMode(im, cc); });
			O.modes.push(mode === null ? null : "" + mode);
			// Its light path, as ChannelMetadata reads it
			var il = get(function () { return meta.getChannelIlluminationType(im, cc); });
			O.il.push(il === null ? null : "" + il);
			var cmv = get(function () { return meta.getChannelContrastMethod(im, cc); });
			O.cm.push(cmv === null ? null : "" + cmv);
			// The acquisition check's, as Image agreement.js reads them
			O.lw.push(qty(get(function () { return meta.getChannelLightSourceSettingsWavelength(im, cc); }), U.NANOMETER));
			var att = get(function () { return meta.getChannelLightSourceSettingsAttenuation(im, cc); });
			var av = (att === null) ? null : get(function () { return att.getValue(); });
			// A Float: seven figures, so 0.9 is not 0.8999999761581421
			O.att.push((av === null || isNaN(Number(av))) ? null : Number(Number(av).toPrecision(7)));
			var g = get(function () { return meta.getDetectorSettingsGain(im, cc); });
			O.gain.push((g === null || isNaN(Number(g))) ? null : Number(g));
			var o = get(function () { return meta.getDetectorSettingsOffset(im, cc); });
			O.off.push((o === null || isNaN(Number(o))) ? null : Number(o));
			O.pin.push(qty(get(function () { return meta.getChannelPinholeSize(im, cc); }), U.MICROMETER));
			O.exp.push([]);
		}
		// Each channel's distinct plane exposures, ms
		var np = get(function () { return meta.getPlaneCount(im); });
		np = np === null ? 0 : Number(np);
		for (var p = 0; p < np; p++) {
			var pp = p;
			var theC = get(function () { return meta.getPlaneTheC(im, pp); });
			if (theC === null) continue;
			var ci = Number(theC.getValue());
			if (isNaN(ci) || ci < 0 || ci >= nC) continue;
			var ev = qty(get(function () { return meta.getPlaneExposureTime(im, pp); }), U.MILLISECOND);
			if (ev === null) continue;
			var known = false;
			for (var q = 0; q < O.exp[ci].length; q++) if (O.exp[ci][q] == ev) known = true;
			if (!known) O.exp[ci].push(ev);
		}
		// The objective, through the image's own link (Image agreement.js)
		var oid = get(function () { return meta.getObjectiveSettingsID(im); });
		if (oid !== null) {
			var ni = get(function () { return meta.getInstrumentCount(); });
			ni = ni === null ? 0 : Number(ni);
			var found = false;
			for (var i = 0; i < ni && !found; i++) {
				var ii = i;
				var no = get(function () { return meta.getObjectiveCount(ii); });
				no = no === null ? 0 : Number(no);
				for (var k = 0; k < no; k++) {
					var kk = k;
					var id = get(function () { return meta.getObjectiveID(ii, kk); });
					if (id === null || ("" + id) != ("" + oid)) continue;
					var na = get(function () { return meta.getObjectiveLensNA(ii, kk); });
					O.na = (na === null || isNaN(Number(na))) ? null : Number(na);
					O.model = text(get(function () { return meta.getObjectiveModel(ii, kk); }));
					found = true;
					break;
				}
			}
		}
		return O;
	}

	// Rhino wraps a Java exception, Nashorn hands it over bare
	function failWords(e, path) {
		var je = e;
		try { if (e != null && e.javaException) je = e.javaException; } catch (e1) { je = e; }
		var cls = "", msg = "" + e;
		try { cls = "" + je.getClass().getName(); msg = "" + je.getMessage(); } catch (e2) { cls = ""; }
		if (cls == "loci.formats.UnknownFormatException") return "Bio-Formats does not know this file's format";
		if (cls == "java.io.FileNotFoundException") return "The file was not found";
		if (cls == "" && /Packages|is not a function|not a constructor|Cannot find/.test(msg)) return "Bio-Formats is not available here";
		msg = msg.replace(/[\r\n\t]+/g, " ");
		if (msg.length > 160) msg = msg.substring(0, 157) + "...";
		return "The file could not be read: " + msg;
	}

	// The header of a file through Bio-Formats: its key table, OME's values.
	// Where the program evaluating this file has put its zipOnce beside it,
	// an ImageJ ZIP is read as the program reads it, its TIFF decompressed once,
	// and the format is still the one Bio-Formats gives the ZIP
	function bfRead(path, series) {
		var R = { ok: false, why: "", nC: 0, seriesCount: 0, readerFormat: "", ome: null, K: null };
		var reader = null;
		var viaZip = typeof zipOnce == "function" && typeof zipDone == "function";
		var zo = viaZip ? zipOnce(path) : { id: String(path), zip: "" };
		try {
			reader = new Packages.loci.formats.ImageReader();
			// One file, as the programs open it (group_files off), so its series are theirs
			reader.setGroupFiles(false);
			var meta = Packages.loci.formats.MetadataTools.createOMEXMLMetadata();
			reader.setMetadataFiltered(true);
			reader.setMetadataStore(meta);
			reader.setId(zo.id);
			R.seriesCount = Number(reader.getSeriesCount());
			if (series >= R.seriesCount) {
				R.why = "The file holds " + R.seriesCount + " series, and series " + (series + 1) + " was asked for";
			} else {
				reader.setSeries(series);
				R.readerFormat = zo.zip != "" ? "" + new Packages.loci.formats["in"].ZipReader().getFormat() : "" + reader.getFormat();
				R.K = tableOf(reader.getGlobalMetadata(), reader.getSeriesMetadata());
				R.ome = omeFacts(meta, series, reader);
				R.nC = R.ome.nC;
				R.ok = true;
			}
		} catch (e) {
			zo.failed = true;
			R.why = failWords(e, path);
		} finally {
			try { if (reader !== null) reader.close(); } catch (e2) { R.closeFailed = true; }
			if (viaZip) zipDone(zo);
		}
		return R;
	}

	// ============================ an ImageJ TIFF ============================

	// The first IFD, from the header alone: null when the file is not an
	// ImageJ TIFF, else its Info, channels and calibration as ImageJ's open
	// decides it (InventedScale's reading of the unit)
	// An OME-TIFF is left to Bio-Formats, as InventedScale leaves it: ImageJ
	// does not read the OME scale, and Micro-Manager writes an ImageJ
	// description beside its OME-XML with a resolution that is no scale
	function ijTiff(path) {
		var low = path.toLowerCase();
		if (!endsWith(low, ".tif") && !endsWith(low, ".tiff")) return null;
		if (endsWith(low, ".ome.tif") || endsWith(low, ".ome.tiff")) return null;
		var f = new Packages.java.io.File(path).getAbsoluteFile();
		var fis = new Packages.ij.io.TiffDecoder(f.getParent() + Packages.java.io.File.separator, f.getName()).getTiffInfo();
		if (fis == null || fis.length < 1) return null;
		var fi = fis[0];
		var desc = fi.description == null ? "" : "" + fi.description;
		if (!startsWith(desc, "ImageJ=")) return null;
		var props = new Packages.ij.io.FileOpener(fi).decodeDescriptionString(fi);
		var ch = 1;
		if (props != null) {
			var c = props.getProperty("channels");
			if (c != null) {
				var n = parseInt("" + c, 10);
				if (n > 0) ch = n;
			}
		}
		return { info: fi.info == null ? "" : "" + fi.info, channels: ch, pw: Number(fi.pixelWidth), ph: Number(fi.pixelHeight),
			unit: fi.unit == null ? "" : strip("" + fi.unit) };
	}

	// InventedScale's second test, of a plain TIFF Bio-Formats read: ImageJ's
	// reader finds no unit
	function tiffUnitNone(path) {
		try {
			var low = path.toLowerCase();
			if (!endsWith(low, ".tif") && !endsWith(low, ".tiff")) return false;
			if (endsWith(low, ".ome.tif") || endsWith(low, ".ome.tiff")) return false;
			var f = new Packages.java.io.File(path).getAbsoluteFile();
			var fis = new Packages.ij.io.TiffDecoder(f.getParent() + Packages.java.io.File.separator, f.getName()).getTiffInfo();
			if (fis == null || fis.length < 1) return false;
			var fi = fis[0];
			new Packages.ij.io.FileOpener(fi).decodeDescriptionString(fi);
			var u = fi.unit == null ? "" : strip("" + fi.unit);
			return u == "" || u == "pixel" || u == "pixels";
		} catch (e) { return false; }
	}

	// Micrometres in one of ImageJ's units, or 0 for none it knows
	function unitScale(u) {
		var s = ("" + u).toLowerCase();
		var mu = [MICRO + "m", String.fromCharCode(0x3BC) + "m", "um", "micron", "microns", "micrometer", "micrometers", "micrometre", "micrometres"];
		if (mu.indexOf(s) >= 0) return 1;
		if (s == "nm" || s == "nanometer" || s == "nanometers") return 1e-3;
		if (s == "mm" || s == "millimeter" || s == "millimeters") return 1e3;
		if (s == "cm" || s == "centimeter" || s == "centimeters") return 1e4;
		if (s == "m" || s == "meter" || s == "meters" || s == "metre" || s == "metres") return 1e6;
		if (s == "inch" || s == "inches" || s == "in") return 25400;
		return 0;
	}

	// ============================ the fields ============================

	function eq(a, b) {
		return Math.abs(a - b) <= Math.max(1e-9, 1e-3 * Math.max(Math.abs(a), Math.abs(b)));
	}
	function show(v) { return typeof v === "number" ? fmt(v, 6) : "" + v; }
	// A number in sig significant digits, no exponent, no trailing zeros
	function fmt(x, sig) {
		if (x === null || x === undefined || isNaN(x) || !isFinite(x)) return "";
		if (x === 0) return "0";
		// Half up on the shortest decimal, the text String gives in either engine,
		// never toExponential's own rounding: Rhino rounds the stored binary value
		// and Nashorn the shortest decimal, so 0.08625 at three digits showed
		// 0.0862 in one and 0.0863 in the other. This is Nashorn's, Fiji's
		var s = String(Math.abs(x)), e = 0, at = s.indexOf("e");
		if (at >= 0) {
			e = parseInt(s.substring(at + 1), 10);
			s = s.substring(0, at);
		}
		var dot = s.indexOf(".");
		if (dot < 0) dot = s.length;
		var all = s.replace(".", ""), lead = 0;
		while (lead < all.length - 1 && all.charAt(lead) == "0") lead++;
		e += dot - 1 - lead;
		var digits = all.substring(lead);
		if (digits.length > sig) {
			var up = digits.charAt(sig) >= "5";
			digits = digits.substring(0, sig);
			if (up) {
				var k = sig - 1;
				while (k >= 0 && digits.charAt(k) == "9") k--;
				if (k < 0) {
					digits = "1";
					e++;
				} else digits = digits.substring(0, k) + String.fromCharCode(digits.charCodeAt(k) + 1);
			}
		}
		while (digits.length < sig) digits += "0";
		var out;
		if (e >= 0) {
			while (digits.length < e + 1) digits += "0";
			var ip = digits.substring(0, e + 1), fp = digits.substring(e + 1);
			while (fp.length > 0 && fp.charAt(fp.length - 1) == "0") fp = fp.substring(0, fp.length - 1);
			out = fp.length > 0 ? ip + "." + fp : ip;
		} else {
			var z = "";
			for (var i = 1; i < -e; i++) z += "0";
			var f = digits;
			while (f.length > 0 && f.charAt(f.length - 1) == "0") f = f.substring(0, f.length - 1);
			out = "0." + z + f;
		}
		return (x < 0 ? "-" : "") + out;
	}

	// Two statements of one fact: one value, or none and a conflict. A number
	// of zero or below, or none at all, is not stated. numeric "any" keeps a
	// zero or a negative (a gain, an offset or an attenuation of 0 is a value)
	function combine(what, a, aNote, b, bNote, numeric, C) {
		if (a === undefined) a = null;
		if (b === undefined) b = null;
		if (numeric === "any") {
			if (a !== null && isNaN(Number(a))) a = null;
			if (b !== null && isNaN(Number(b))) b = null;
		} else if (numeric) {
			if (a !== null && !(Number(a) > 0)) a = null;
			if (b !== null && !(Number(b) > 0)) b = null;
		}
		if (a === null && b === null) return { value: null, note: "" };
		if (a === null) return { value: b, note: bNote };
		if (b === null) return { value: a, note: aNote };
		var agree = numeric ? eq(a, b) : (strip("" + a) == strip("" + b));
		if (agree) return { value: a, note: aNote + ", agrees with " + bNote };
		C.push(what + ": " + aNote + " says " + show(a) + ", " + bNote + " says " + show(b));
		return { value: null, note: NOT + ", " + aNote + " says " + show(a) + " and " + bNote + " says " + show(b), conflict: true };
	}

	// A rule's answer as a value and a note; why when it refused
	function scalarOf(ans, defNote) {
		if (ans === null || ans === undefined) return { value: null, note: "", why: "" };
		if (isRefused(ans)) return { value: null, note: "", why: ans.refused };
		if (isFact(ans)) return { value: ans.value, note: ans.note || defNote, why: "" };
		return { value: ans, note: defNote, why: "" };
	}
	function listOf(ans, nC, defNote) {
		var out = { vals: [], note: defNote, why: "" };
		var list = null;
		if (isRefused(ans)) out.why = ans.refused;
		else if (isFact(ans)) { list = ans.value; out.note = defNote + ", " + ans.note; }
		else if (isArray(ans)) list = ans;
		for (var c = 0; c < nC; c++) out.vals.push(list !== null && c < list.length && list[c] !== undefined ? list[c] : null);
		return out;
	}
	function modalityOfModes(modes) {
		var wide = false;
		for (var i = 0; i < modes.length; i++) {
			if (modes[i] === null) continue;
			if (SECTIONED.indexOf(modes[i]) >= 0) return "Confocal";
			if (WIDE.indexOf(modes[i]) >= 0) wide = true;
		}
		return wide ? "Widefield" : null;
	}
	function modalityOfClasses(vals) {
		var wide = false;
		for (var i = 0; i < vals.length; i++) {
			if (vals[i] == "Sectioned") return "Confocal";
			if (vals[i] == "Widefield") wide = true;
		}
		return wide ? "Widefield" : null;
	}
	// A confocal image's sectioned modes, OME's and the vendor keys': how many
	// are stated and how many of them a spinning disk's
	function sectionedOf(modes, classes, kinds) {
		var S = { ome: 0, omeSpin: 0, key: 0, keySpin: 0 };
		for (var i = 0; i < modes.length; i++) {
			if (modes[i] === null || SECTIONED.indexOf(modes[i]) < 0) continue;
			S.ome++;
			if (modes[i] == "SpinningDiskConfocal") S.omeSpin++;
		}
		for (var c = 0; c < classes.length; c++) {
			if (classes[c] != "Sectioned") continue;
			S.key++;
			if (c < kinds.length && kinds[c] == "Spinning disk") S.keySpin++;
		}
		return S;
	}

	// Image kind.js's nameAgrees, as it is there
	function nameAgrees(name, nm) {
		if (name == null) return true;
		var s = ("" + name).replace(/[|\r\n\t]+/g, " ").replace(/^\s+|\s+$/g, "");
		if (s == "" || s.toLowerCase() == "null") return true;
		var nums = s.match(/\d+(\.\d+)?/g);
		if (nums == null) return false;
		for (var k = 0; k < nums.length; k++) {
			if (Math.abs(parseFloat(nums[k]) - nm) <= 2) return true;
		}
		return false;
	}

	function blank(path, series) {
		return { ok: false, why: "", route: "", file: "" + path, source: "", format: "", series: series, seriesCount: 0, channels: 0,
			pixel: { value: null, note: NOT }, na: { value: null, note: NOT, model: null }, modality: { value: null, note: NOT },
			names: [], emission: [], excitation: [], bright: [], conflicts: [] };
	}

	// The fields from OME's values (O, or null) and a key table's rule
	// answers (A, or null), for nC channels
	function fields(out, O, A, nC, fm, idGuardFailed) {
		var C = out.conflicts;
		var T = TABLE_OF[fm] || "";
		var notes = CHANNEL_NOTE[T] || {};
		var none = A === null ? {} : A;
		// The pixel size: x and y, the coarser when they differ
		var vx = scalarOf(none.pixel_x, ""), vy = scalarOf(none.pixel_y, "");
		var x = combine("Pixel calibration x", O ? O.px : null, "OME PhysicalSizeX", vx.value, vx.note, true, C);
		var y = combine("Pixel calibration y", O ? O.py : null, "OME PhysicalSizeY", vy.value, vy.note, true, C);
		out.pixel = joinXY(x, y);
		// The NA, then the objective's name as a fallback only
		var vn = scalarOf(none.objective_na, ""), vm = scalarOf(none.objective_model, "");
		var oNa = (O && O.na !== null && O.na > 0) ? O.na : null;
		var na = combine("Numerical aperture", oNa, "OME objective NA", vn.value, vn.note, true, C);
		var model = (O && O.model !== null) ? O.model : vm.value;
		out.na = { value: na.value, note: na.note, model: model === null ? null : "" + model };
		if (na.value === null && !na.conflict) {
			var parsed = null;
			try { parsed = naFromModel(model === null ? null : "" + model); } catch (e) { parsed = null; }
			if (parsed !== null && parsed > 0) out.na = { value: parsed, note: "parsed from the objective's name, " + model, model: "" + model };
			else out.na.note = model === null ? NOT + " in the file" : NOT + ", and the objective's name " + model + " holds none";
		}
		if (vn.why != "" && out.na.value === null) out.na.note += " (" + vn.why + ")";
		// Widefield or confocal
		var vmod = listOf(none.modality, nC, notes.modality || "");
		var mo = combine("Widefield or confocal", O ? modalityOfModes(O.modes) : null, "OME acquisition mode",
			modalityOfClasses(vmod.vals), vmod.note, false, C);
		var moNote = mo.note;
		if (mo.value === null && !mo.conflict) moNote = NOT + " in the file" + (vmod.why != "" ? " (" + vmod.why + ")" : "");
		// A spinning disk: every sectioned mode stated is one
		if (mo.value == "Confocal") {
			var S = sectionedOf(O ? O.modes : [], vmod.vals, listOf(none.spinning, nC, "").vals);
			if (S.ome + S.key > 0 && S.omeSpin == S.ome && S.keySpin == S.key) {
				mo.value = "Spinning disk";
				moNote += ", " + (S.ome > 0 ? "OME SpinningDiskConfocal" : "") + (S.ome > 0 && S.key > 0 ? " and " : "")
					+ (S.key > 0 ? "the mode key names a spinning disk" : "");
			}
		}
		out.modality = { value: mo.value, note: moNote };
		// Per channel
		var vnames = listOf(none.channel_name, nC, notes.channel_name || "");
		var vem = listOf(none.emission, nC, notes.emission || "");
		var vex = listOf(none.excitation, nC, notes.excitation || "");
		out.names = [];
		out.emission = [];
		out.excitation = [];
		out.bright = [];
		for (var c = 0; c < nC; c++) {
			var label = "Channel " + (c + 1);
			var nm = combine(label + " name", O ? O.names[c] : null, "OME", text(vnames.vals[c]), vnames.note, false, C);
			out.names.push(nm.value === null ? null : "" + nm.value);
			var em = combine(label + " emission", O ? O.em[c] : null, "OME emission", vem.vals[c], vem.note, true, C);
			if (em.value !== null && O && vem.vals[c] === null && idGuardFailed && !nameAgrees(nm.value, em.value)) {
				em = { value: null, note: NOT + ", OME's " + fmt(em.value, 6) + " nm disagrees with the channel's name and the file's own channel list is not this image's" };
			}
			if (em.value === null && em.note == "") em.note = NOT + " in the file" + (vem.why ? " (" + vem.why + ")" : "");
			out.emission.push({ value: em.value, note: em.note });
			var ex = combine(label + " excitation", O ? O.ex[c] : null, "OME excitation", vex.vals[c], vex.note, true, C);
			if (ex.value === null && ex.note == "") ex.note = NOT + " in the file" + (vex.why ? " (" + vex.why + ")" : "");
			out.excitation.push({ value: ex.value, note: ex.note });
			// Its type: OME's light path, and the name OME and the file give
			out.bright.push(brightOf([O ? O.names[c] : null, nm.value], O ? O.il[c] : null, O ? O.cm[c] : null));
		}
		acquired(out, O, none, nC, fm, x, y);
	}

	// THE ACQUISITION CHECK'S FIELDS, into out.acq: the same two
	// statements combined the same way, with their conflicts kept apart from
	// the sampling facts' (out.conflicts, which the details verdict writes).
	// The filter cube is the vendor's alone: OME holds no cube name. A CZI's
	// exposure is its own Information|Image|Channel|ExposureTime when it has
	// that list (a list the Id guard or the count refuses states none): OME's
	// is the experiment's first N tracks, inactive ones included, and wrong when
	// there is one
	function acquired(out, O, A, nC, fm, x, y) {
		var C = [];
		var Q = { px: x.conflict ? null : x.value, py: y.conflict ? null : y.value, objective: out.na.model,
			names: out.names, excitation: [], emission: [], lightWl: [], cube: [], exposure: [], light: [], gain: [], offset: [],
			pinhole: [], conflicts: C };
		var vlw = listOf(A.light_wavelength, nC, ""), vcube = listOf(A.filter_cube, nC, ""), vexp = listOf(A.exposure, nC, "");
		var vatt = listOf(A.attenuation, nC, ""), vgain = listOf(A.detector_gain, nC, ""), voff = listOf(A.detector_offset, nC, "");
		var vpin = listOf(A.pinhole, nC, "");
		var cziList = fm == "CZI" && A.exposure !== null && A.exposure !== undefined;
		for (var c = 0; c < nC; c++) {
			var label = "Channel " + (c + 1);
			Q.excitation.push(out.excitation[c].value);
			Q.emission.push(out.emission[c].value);
			Q.lightWl.push(combine(label + " light source wavelength", O ? O.lw[c] : null, "OME", vlw.vals[c], "the file's key", true, C).value);
			Q.cube.push(text(vcube.vals[c]));
			var oe = null;
			if (O && O.exp[c].length == 1) oe = O.exp[c][0];
			if (cziList) Q.exposure.push(pos(vexp.vals[c]));
			else Q.exposure.push(combine(label + " exposure", oe, "OME", vexp.vals[c], "the file's key", true, C).value);
			Q.light.push(combine(label + " light level", O ? O.att[c] : null, "OME", vatt.vals[c], "the file's key", "any", C).value);
			Q.gain.push(combine(label + " gain", O ? O.gain[c] : null, "OME", vgain.vals[c], "the file's key", "any", C).value);
			Q.offset.push(combine(label + " offset", O ? O.off[c] : null, "OME", voff.vals[c], "the file's key", "any", C).value);
			Q.pinhole.push(combine(label + " pinhole", O ? O.pin[c] : null, "OME", vpin.vals[c], "the file's key", true, C).value);
		}
		out.acq = Q;
	}
	function noAcquired(out, nC) {
		var Q = { px: null, py: null, objective: null, names: [], excitation: [], emission: [], lightWl: [], cube: [], exposure: [],
			light: [], gain: [], offset: [], pinhole: [], conflicts: [] };
		for (var c = 0; c < nC; c++) {
			Q.names.push(null); Q.excitation.push(null); Q.emission.push(null); Q.lightWl.push(null); Q.cube.push(null);
			Q.exposure.push(null); Q.light.push(null); Q.gain.push(null); Q.offset.push(null); Q.pinhole.push(null);
		}
		out.acq = Q;
	}

	function joinXY(x, y) {
		if (x.conflict || y.conflict) return { value: null, note: x.conflict ? x.note : y.note, conflict: true };
		if (x.value === null && y.value === null) return { value: null, note: "" };
		if (x.value === null) return { value: y.value, note: y.note + ", y only" };
		if (y.value === null) return { value: x.value, note: x.note + ", x only" };
		if (eq(x.value, y.value)) return { value: x.value, note: x.note };
		var big = Math.max(x.value, y.value);
		return { value: big, note: x.note + ", x " + fmt(x.value, 6) + " and y " + fmt(y.value, 6) + " " + MICRO + "m differ, the coarser is used" };
	}

	// An ImageJ TIFF's pixel size: its calibration, checked against what its
	// file states (src, a joinXY answer)
	function calibrated(T, src, C) {
		var sc = unitScale(T.unit);
		var none = (T.unit == "" || T.unit == "pixel" || T.unit == "pixels");
		if (none || sc == 0 || !(T.pw > 0) || !(T.ph > 0)) {
			var why = none ? "the image has no scale" : "the image's unit " + T.unit + " is not a length";
			if (src.value !== null) return { value: src.value, note: src.note + " (" + why + ")" };
			return { value: null, note: NOT + ", " + why + (src.conflict ? " and " + src.note : " and its file states none") };
		}
		var px = T.pw * sc, py = T.ph * sc;
		var v = Math.max(px, py);
		var note = "the ImageJ calibration";
		if (!eq(px, py)) note += ", x " + fmt(px, 6) + " and y " + fmt(py, 6) + " " + MICRO + "m differ, the coarser is used";
		if (src.conflict) return { value: null, note: src.note };
		if (src.value === null) {
			if (px == 1 && py == 1) return { value: null, note: NOT + ", 1 x 1 " + MICRO + "m with nothing in its file stating it, taken as no scale" };
			return { value: v, note: note };
		}
		if (eq(v, src.value)) return { value: v, note: note + ", agrees with " + src.note };
		C.push("Pixel calibration: the ImageJ calibration says " + fmt(v, 6) + ", " + src.note + " says " + fmt(src.value, 6));
		return { value: null, note: NOT + ", the ImageJ calibration says " + fmt(v, 6) + " and " + src.note + " says " + fmt(src.value, 6), conflict: true };
	}

	function finishNotes(out) {
		if (out.pixel.note == "") out.pixel.note = NOT + " in the file";
		if (out.modality.note == "") out.modality.note = NOT + " in the file";
		if (out.na.note == "") out.na.note = NOT + " in the file";
	}

	// A source file through Bio-Formats, into out
	function fromSource(out, path, series) {
		var R = bfRead(path, series);
		out.seriesCount = R.seriesCount;
		if (!R.ok) return R;
		var fm = formatOf(path);
		out.format = fm != "" ? fm : (/\.ome\.tiff?$/i.test(path) ? "OME-TIFF" : R.readerFormat);
		out.channels = R.nC;
		var A = fm != "" ? answers(R.K, R.nC, fm) : null;
		var guard = fm == "CZI" && !cziIdsAreTheImage(R.K, R.nC);
		fields(out, R.ome, A, R.nC, fm, guard);
		// InventedScale: a plain TIFF's 1 x 1 with no unit is no scale
		if (out.pixel.value === 1 && R.ome.px === 1 && R.ome.py === 1 && tiffUnitNone(path)) {
			out.pixel = { value: null, note: NOT + ", 1 x 1 with no unit in the file, taken as no scale" };
			out.acq.px = null;
			out.acq.py = null;
		}
		return R;
	}

	function read(path, series) {
		var p = path == null ? "" : "" + path;
		var s = parseInt(series, 10);
		if (isNaN(s) || s < 0) s = 0;
		var out = blank(p, s);
		try {
			var f = new Packages.java.io.File(p);
			if (p == "" || !f.isFile()) {
				out.why = "The file was not found";
				return out;
			}
			var T = null;
			try { T = ijTiff(p); } catch (eT) { T = null; }
			if (T === null) {
				// Route 1: a source file
				var R = fromSource(out, p, s);
				if (!R.ok) {
					out.why = R.why;
					return out;
				}
				out.ok = true;
				out.route = "source";
				out.source = p;
				finishNotes(out);
				return out;
			}
			// Route 2: an ImageJ TIFF
			out.channels = T.channels;
			out.seriesCount = 1;
			var K = parseInfo(T.info);
			var loc = text(kget(K, "Location"));
			var fm = loc === null ? "" : formatOf(loc);
			out.source = loc === null ? "" : loc;
			var src = { value: null, note: "" };
			var done = false;
			if (fm != "" && K.order.length > 0) {
				out.route = "info";
				out.format = fm;
				var A = answers(K, T.channels, fm);
				var guard = fm == "CZI" && !cziIdsAreTheImage(K, T.channels);
				fields(out, null, A, T.channels, fm, guard);
				src = out.pixel;
				done = true;
			}
			if (!done) {
				out.route = "calibration only";
				for (var c2 = 0; c2 < T.channels; c2++) {
					out.names.push(null);
					out.emission.push({ value: null, note: NOT + ", the image's Info names no file whose keys can be read" });
					out.excitation.push({ value: null, note: NOT + ", the image's Info names no file whose keys can be read" });
					out.bright.push({ value: false, light: false, note: "Fluorescence: the image's Info names no file whose keys can be read" });
				}
				noAcquired(out, T.channels);
			}
			out.pixel = calibrated(T, src, out.conflicts);
			// The check's x and y: the calibration's own when it gave the value,
			// else the Info's (calibrated's other answers), else none
			var tsc = unitScale(T.unit);
			if (out.pixel.value === null) {
				out.acq.px = null;
				out.acq.py = null;
			} else if (tsc > 0 && T.pw > 0 && T.ph > 0) {
				out.acq.px = T.pw * tsc;
				out.acq.py = T.ph * tsc;
			}
			out.ok = true;
			finishNotes(out);
			return out;
		} catch (e) {
			out.ok = false;
			out.why = failWords(e, p);
			return out;
		}
	}

	// ============================ the verdict ============================

	function val(v) {
		if (v !== null && v !== undefined && typeof v === "object" && !isArray(v) && v.value !== undefined) v = v.value;
		if (v === null || v === undefined || v === "") return null;
		return v;
	}
	function numVal(v) {
		v = val(v);
		if (v === null) return null;
		var x = Number(v);
		return (isNaN(x) || x <= 0) ? null : x;
	}
	function andList(items) {
		if (items.length == 1) return items[0];
		return items.slice(0, items.length - 1).join(", ") + " and " + items[items.length - 1];
	}
	// The programs' name rule (ChannelMetadata's): a name holding
	// brightfield or bright field, or the word bf, dic, trans, transmitted or
	// transmission
	function brightName(name) {
		if (name === null || name === undefined) return false;
		var low = ("" + name).replace(/[|\t\r\n]/g, " ").toLowerCase();
		if (low.indexOf("brightfield") >= 0 || low.indexOf("bright field") >= 0) return true;
		var words = low.split(/[^a-z0-9]+/);
		for (var w = 0; w < words.length; w++) {
			if (words[w] == "bf" || words[w] == "dic") return true;
			if (words[w] == "trans" || words[w] == "transmitted" || words[w] == "transmission") return true;
		}
		return false;
	}
	// One channel's type, by the programs' rule: its illumination (il) and
	// contrast method (cm), as OME states them, and any of its names
	function brightOf(names, il, cm) {
		var why = [];
		if (il !== null && il !== undefined && ("" + il).toLowerCase().indexOf("transmitted") >= 0) why.push("OME illumination " + il);
		if (cm !== null && cm !== undefined) {
			var c = ("" + cm).toLowerCase();
			if (c == "brightfield" || c == "dic" || c == "phase") why.push("OME contrast method " + cm);
		}
		var light = why.length > 0;
		for (var i = 0; i < names.length; i++) {
			if (brightName(names[i])) { why.push("its name, " + names[i]); break; }
		}
		if (why.length == 0) return { value: false, light: false, note: "Fluorescence: nothing in the file says brightfield" };
		return { value: true, light: light, note: "Brightfield: " + andList(why) };
	}
	function isBright(v) {
		if (v !== null && v !== undefined && typeof v === "object" && !isArray(v) && v.value !== undefined) v = v.value;
		return v === true;
	}
	// One microscope's sampling rule, or null
	function samplingRule(microscope) {
		var m = val(microscope);
		if (m === null) return null;
		m = "" + m;
		return SAMPLING_RULE.hasOwnProperty(m) ? SAMPLING_RULE[m] : null;
	}
	// The rules in words: each rule once, with the microscopes taking it
	function ruleWords() {
		var keys = [], who = {};
		for (var i = 0; i < MICROSCOPES.length; i++) {
			var R = SAMPLING_RULE[MICROSCOPES[i]];
			var k = R.wave + " / (" + R.factor + " x NA)";
			if (who[k] === undefined) { who[k] = []; keys.push(k); }
			who[k].push(MICROSCOPES[i].toLowerCase());
		}
		var out = [];
		for (var j = 0; j < keys.length; j++) out.push(keys[j] + " for " + andList(who[keys[j]]));
		return out.join(", ") + ", and the wavelength of a brightfield channel's light / (" + BRIGHT_FACTOR + " x NA)";
	}
	// The one wavelength a rule takes, of a channel's emission and excitation
	function waveOf(rule, em, ex) {
		if (rule === null) return null;
		return rule.wave == "excitation" ? ex : em;
	}
	function verdict(pixel, na, modality, wavelengths, bright) {
		var px = numVal(pixel), a = numVal(na);
		var rule = samplingRule(modality);
		var wl = wavelengths;
		if (!isArray(wl)) wl = (wl === null || wl === undefined) ? [] : [wl];
		var bl = bright;
		if (!isArray(bl)) bl = (bl === null || bl === undefined) ? [] : [bl];
		var out = [];
		for (var c = 0; c < Math.max(1, wl.length); c++) {
			var w = c < wl.length ? numVal(wl[c]) : null;
			// A brightfield channel: its microscope's wavelength, BRIGHT_FACTOR
			var bf = c < bl.length && isBright(bl[c]);
			var R = (rule === null || !bf) ? rule : { wave: rule.wave, factor: BRIGHT_FACTOR };
			var miss = [];
			if (px === null) miss.push("the pixel calibration");
			if (a === null) miss.push("the numerical aperture");
			if (R === null) miss.push("the microscope");
			if (w === null) miss.push(bf ? "the wavelength of its light" : (R === null ? "a wavelength" : "the " + R.wave));
			var needed = (a !== null && w !== null && R !== null) ? w / (R.factor * a) / 1000 : null;
			if (miss.length > 0) {
				out.push({ needed: needed, verdict: "Not stated", why: "Needs " + andList(miss), bright: bf });
				continue;
			}
			var fine = px <= needed * (1 + 1e-12);
			out.push({ needed: needed, verdict: fine ? ADEQUATE : UNDERSAMPLED, bright: bf,
				why: "Actual sampling " + fmt(px, 3) + " " + MICRO + "m is " + (fine ? "no larger than" : "larger than") + " the minimum sampling " + fmt(needed, 3) + " " + MICRO + "m, from "
					+ (bf ? "brightfield light of " : R.wave + " ") + fmt(w, 4) + " nm at numerical aperture " + fmt(a, 3) });
		}
		return out;
	}

	// ============================ the details ============================

	function csv(v) {
		var s = "" + v;
		if (s.indexOf(",") >= 0 || s.indexOf("\"") >= 0 || s.indexOf("\n") >= 0 || s.indexOf("\r") >= 0) return "\"" + s.replace(/"/g, "\"\"") + "\"";
		return s;
	}
	function cell(x, sig) { return (x === null || x === undefined) ? NOT : fmt(x, sig); }
	// Wavelength_Used names the wavelength the verdict took, Emission with
	// Widefield and Excitation with Confocal, Emission
	// with Spinning disk, by SAMPLING_RULE, and Wavelength_Used_nm is
	// its value; both not stated without a microscope. Channel_Type is
	// Brightfield or Fluorescence: the run's own types when it gives
	// them, so the record judges a channel as the run moved it
	var DETAILS_HEAD = "Channel,Channel_Name,Channel_Type,Pixel_Calibration_um,Numerical_Aperture,Microscope,Emission_nm,Excitation_nm,Wavelength_Used,Wavelength_Used_nm,Minimum_Sampling_um,Verdict,Read_From";

	function readFrom(M) {
		if (!M.ok) return "Nothing read, " + M.why;
		var name = M.source == "" ? leaf(M.file) : leaf(M.source);
		var w;
		if (M.route == "source") w = "Source file " + name + (M.seriesCount > 1 ? ", series " + (M.series + 1) + " of " + M.seriesCount : "");
		else if (M.route == "info") w = "The image's Info, the keys of " + name + " (" + M.format + ")";
		else w = "The ImageJ calibration only";
		if (M.conflicts.length > 0) w += ". Conflict: " + M.conflicts.join(". ");
		return w;
	}
	function leaf(p) {
		var s = ("" + p).replace(/\\/g, "/");
		var at = s.lastIndexOf("/");
		return at >= 0 ? s.substring(at + 1) : s;
	}

	function detailsRows(path, series, bright) {
		var M = read(path, series);
		var lines = [DETAILS_HEAD];
		var n = Math.max(1, M.channels);
		var wl = [], B = [];
		var given = (bright === null || bright === undefined) ? null : "" + bright;
		for (var c = 0; c < n; c++) {
			var e = c < M.emission.length ? M.emission[c].value : null;
			var x = c < M.excitation.length ? M.excitation[c].value : null;
			wl.push(waveOf(samplingRule(M.modality.value), e, x));
			B.push(given !== null ? given.indexOf("," + (c + 1) + ",") >= 0 : (c < M.bright.length && M.bright[c].value === true));
		}
		var V = verdict(M.pixel.value, M.na.value, M.modality.value, wl, B);
		var from = readFrom(M);
		for (var k = 0; k < n; k++) {
			var nm = k < M.names.length && M.names[k] !== null ? M.names[k] : NOT;
			var emv = k < M.emission.length ? M.emission[k].value : null, exv = k < M.excitation.length ? M.excitation[k].value : null;
			var mod = M.modality.value;
			var rule = samplingRule(mod);
			var used = rule === null ? NOT : (rule.wave == "excitation" ? "Excitation" : "Emission");
			var usedV = waveOf(rule, emv, exv);
			var row = [M.channels > 0 ? "" + (k + 1) : NOT, nm, B[k] ? "Brightfield" : "Fluorescence", cell(M.pixel.value, 6), cell(M.na.value, 6),
				mod === null ? NOT : mod, cell(emv, 6), cell(exv, 6), used, cell(usedV, 6),
				cell(V[k].needed, 4), V[k].verdict, from];
			for (var r = 0; r < row.length; r++) row[r] = csv(row[r]);
			lines.push(row.join(","));
		}
		return lines.join("\n") + "\n";
	}

	return {
		NOT_STATED: NOT,
		CATEGORIES: CATEGORIES,
		MICROSCOPES: MICROSCOPES,
		read: read,
		verdict: verdict,
		samplingRule: samplingRule,
		ruleWords: ruleWords,
		brightName: brightName,
		brightOf: brightOf,
		detailsRows: detailsRows,
		fromInfo: fromInfo,
		keyTable: keyTable,
		formatOf: formatOf,
		nameAgrees: nameAgrees,
		naFromModel: naFromModel,
		fmt: fmt,
		readFrom: readFrom
	};
})();
