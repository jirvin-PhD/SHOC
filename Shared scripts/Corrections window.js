// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// SHOC's corrections window: what is to be corrected in the image chosen, asked once it is
// chosen, with the choices on top and the image below, one plane of it, as
// FluoroMAP's channel table has its representative image (1 ROI selection/
// Channel table.js). Built on Options sheet.js, loaded with it and evaluated
// with it through eval("script") with one call appended, as every
// script-built window is. It holds no rule of SHOC's: what the image allows
// comes in on the info, read by the macro from the file's header.
//
//   Corrections.spec(info)         the sheet's spec, for OptionsSheet
//   Corrections.size(info)         OptionsSheet.size of it
//   Corrections.open(info)         OptionsSheet.open of it: "OPEN", then the
//                                  macro shows the plane under it and calls
//   Corrections.await()            its answer (THE ANSWER below)
//   Corrections.picture(info, path)  the window as a PNG, never shown
//
// THE CHOICES. Channel alignment and Drift correction, either or both, each a
// box beside its head with a short line under it. Once Channel
// alignment is ticked it offers Per-image offset or Deterministic offset
// under it, with the last
// calculated offset under Deterministic offset. Nothing is ticked or
// chosen to start.
//
// GREYED FROM THE HEADER: Channel alignment needs two channels or
// more, Drift correction more than one time point, each saying why while
// greyed. Proceed is greyed until one is ticked, and with neither possible a
// line says there is nothing to align, Proceed staying off. The title bar names
// the image, and above the choices is what a z stack or a time series holds,
// nothing for a flat image.
//
// THE INFO, one JavaScript object literal:
//   title      the window's title, the image's name put after it
//   name       the image's file name (single), or the representative image's
//              path inside the experiment folder (many)
//   holds      what a z stack or time series holds, "Time series, 120 frames
//              3.68 s apart", "" for a flat image
//   channels   the header's channel count
//   frames     the header's time point count
//   last       the last calculated offset, { when, from }, or null
//   at         { channels, drift, offset }: as it opens (false, false, -1 to
//              start, or as the operator left it when shown again)
//   refuse     a red line, for the window shown again after a refusal; ""
//   x, y       where it goes; centered a third of the way down without
//   scripted   "" for the operator; anything else is returned as it stands
//
// THE ANSWER, as the sheet's: channels=1|0, offset=-1|0|1 (Per-image offset,
// Deterministic offset), drift=1|0, button=Proceed|Cancel, or CLOSED or
// HEADLESS.
//
// WRITTEN TO THE INTERSECTION OF RHINO AND NASHORN: var only, no arrow
// functions, no trailing commas, Packages.* names.

var Corrections = {

	// What each choice does, in one place so a picture draws the same words.
	// The offsets' two are the README's
	TEXTS: {
		channels: "Aligns the channels to a reference channel",
		drift: "Aligns every frame to frame 1",
		offset: ["Align to a reference channel. Corrects random offset caused by rotating filter cubes. Requires channels to have structure that either overlaps or fills holes",
			"Align channels by a set shift. Corrects fixed offset caused by chromatic aberration. Requires a separate reference sample, such as beads"],
		oneChannel: "Needs two or more channels",
		oneFrame: "Needs two or more time points",
		nothing: "Nothing to align: the image has one channel and one time point"
	},
	OFFSET_ITEMS: ["Per-image offset", "Deterministic offset"],

	str: function(v) {
		return (v == null) ? "" : "" + v;
	},

	// The line under Deterministic offset: the last calculated offset, when and
	// from which sample. "" for none yet
	lastLine: function(last) {
		if (last == null) return "";
		var from = this.str(last.from).replace(/[\\\/]+$/, "");
		var cut = Math.max(from.lastIndexOf("/"), from.lastIndexOf("\\"));
		if (cut >= 0) from = from.substring(cut + 1);
		return "Last calculated " + this.str(last.when) + ", from " + from;
	},

	spec: function(info) {
		var at = (info.at != null) ? info.at : { channels: false, drift: false, offset: -1 };
		var canAlign = Number(info.channels) >= 2;
		var canDrift = Number(info.frames) >= 2;
		var title = this.str(info.title);
		if (this.str(info.name) != "") title = title + ": " + this.str(info.name);
		var last = this.lastLine(info.last);
		var offsetTexts = [this.TEXTS.offset[0], this.TEXTS.offset[1] + (last == "" ? "" : "\n" + last)];
		// A key no row has is never satisfied: the way a row is greyed for good
		var rows = [
			{ key: "channels", kind: "check", across: true, head: "Channel alignment", text: this.TEXTS.channels,
				value: canAlign && at.channels === true, needs: canAlign ? "" : "cannot", needsText: this.TEXTS.oneChannel },
			{ key: "offset", kind: "buttons", indent: true, items: this.OFFSET_ITEMS, texts: offsetTexts,
				index: canAlign ? Number(at.offset) : -1, needs: "channels", required: true,
				requiredText: "Choose " + this.OFFSET_ITEMS[0] + " or " + this.OFFSET_ITEMS[1] + " first" },
			{ key: "drift", kind: "check", across: true, head: "Drift correction", text: this.TEXTS.drift,
				value: canDrift && at.drift === true, needs: canDrift ? "" : "cannot", needsText: this.TEXTS.oneFrame }
		];
		return {
			title: title,
			note: this.str(info.holds),
			banner: (canAlign || canDrift) ? "" : this.TEXTS.nothing,
			refuse: this.str(info.refuse),
			rows: rows,
			buttons: [{ label: "Proceed", check: true, needs: "channels|drift" }, "Cancel"],
			x: info.x, y: info.y,
			scripted: this.str(info.scripted)
		};
	},

	size: function(info) {
		return OptionsSheet.size(this.spec(info));
	},
	open: function(info) {
		return OptionsSheet.open(this.spec(info));
	},
	await: function() {
		return OptionsSheet.await();
	},
	picture: function(info, path) {
		return OptionsSheet.picture(this.spec(info), path);
	}
};
