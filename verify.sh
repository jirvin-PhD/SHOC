#!/usr/bin/env bash
#
# verify.sh - structural checks for the SHOC image alignment plugin.
#
#   FIJI_DIR="/path/to/Fiji" ./verify.sh
#                          every check: the text checks, then the script engine
#                          checks (Fiji's own Java, Rhino and Nashorn)
#   ./verify.sh --quick    the text checks only (seconds, no Java)
#
# Runs in bash on Windows (Git Bash), macOS and Linux, from any directory: it
# changes to its own folder. Needs gawk, and for the engine checks a Fiji
# (FIJI_DIR). Exits 1 if any check FAILs, 0 otherwise. Writes nothing here:
# everything temporary goes in one mktemp directory, removed on exit.
#
# THE MEASUREMENT IS FIXED. The ten functions and twelve constants that measure an
# offset are FluoroMAP's, the same text in both programs, and the published
# benchmark measured them. The block check hashes them (the twelve var lines,
# stripped, then the ten function texts, joined by line breaks) and wants BLOCK_MD5
# in both programs, and the correlation helper is held to GROOVY_SHA256. A change to
# either changes the measurement: run a benchmark on the new code before you move
# these constants.

# At below-normal priority: the whole run starts again under nice, which Windows
# gives every Java it launches
if [ -z "$SHOC_VERIFY_NICED" ] && command -v nice >/dev/null; then
	export SHOC_VERIFY_NICED=1
	exec nice -n 10 "$BASH" "$0" "$@"
fi
FIJI_DIR="${FIJI_DIR:-}"

QUICK=0
while [ $# -gt 0 ]; do
	case "$1" in
		--quick) QUICK=1 ;;
		-h|--help) awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0"; exit 0 ;;
		*) echo "unknown option: $1 (try --help)"; exit 2 ;;
	esac
	shift
done

cd "$(dirname "$0")" || exit 2

TMP="$(mktemp -d)" || exit 2
trap 'rm -rf "$TMP"' EXIT

# ONE SET OF TOOLS ON EVERY SYSTEM. A Mac has no timeout, may have no md5sum or
# sha256sum, and its awk, like some Linuxes', is not gawk. Each one missing becomes
# a small command of that name in a folder of this run's own, first on the PATH.
command -v gawk >/dev/null 2>&1 || { echo "verify.sh needs gawk: brew install gawk on a Mac, apt install gawk or the like on Linux"; exit 2; }
mkdir "$TMP/bin" || exit 2
tool() { cat > "$TMP/bin/$1" && chmod +x "$TMP/bin/$1"; }
awk --version </dev/null 2>/dev/null | head -n 1 | grep -q '^GNU Awk' || tool awk <<'EOF'
#!/bin/sh
exec gawk "$@"
EOF
command -v md5sum >/dev/null 2>&1 || tool md5sum <<'EOF'
#!/bin/sh
exec md5 -r "$@"
EOF
command -v sha256sum >/dev/null 2>&1 || tool sha256sum <<'EOF'
#!/bin/sh
exec shasum -a 256 "$@"
EOF
command -v timeout >/dev/null 2>&1 || tool timeout <<'EOF'
#!/bin/sh
seconds="$1"; shift
"$@" &
job=$!
( sleep "$seconds"; kill "$job" ) >/dev/null 2>&1 &
watch=$!
wait "$job"; status=$?
kill "$watch" 2>/dev/null
exit $status
EOF
PATH="$TMP/bin:$PATH"
# What Java's class path is joined with
CPSEP=":"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) CPSEP=";" ;; esac
export CPSEP

MANY="Align many images.ijm"
SINGLE="Align single image.ijm"
PROGRAMS=("$MANY" "$SINGLE")
# The plugin's name, from plugins.config's one entry: the check name_once
# holds every other file to its one constant. The launcher is named after it
NAME="$(grep -v '^#' plugins.config | sed -n 's/^Plugins, "\([^"]*\)", .*/\1/p' | head -n 1)"
[ -n "$NAME" ] || { echo "plugins.config names no Plugins item"; exit 2; }
LAUNCHER="$NAME.js"
SCRIPTS=("$LAUNCHER" "Shared scripts/Alignment choice.js" "Shared scripts/Options sheet.js" "Shared scripts/End of run.js" "Shared scripts/Offsets plot.js" "Shared scripts/Offsets windows.js" "Shared scripts/Image metadata.js" "Shared scripts/Sampling calculator.js" "Shared scripts/Image agreement.js" "Shared scripts/Corrections window.js" "Shared scripts/Program settings.js")
GROOVY="Shared scripts/Correlation.groovy"
CLASS="ChannelAlignmentCorrelation"
FM_CLASS="FluoroMapCorrelation"

# The measurement block and its hash
BLOCK_FNS="MeasureOffset StrictExtremum CandidateMarginOf HighPass NormalizeVariance FullFieldCorrelate StructureScore ChannelNoise DifferenceNoise computeTileSize"
BLOCK_VARS="OffsetSearchRange BackgroundFlattening ShiftCandidateMargin MARGIN_CAP STRUCTURE_SIGMA_SMALL STRUCTURE_SIGMA_LARGE BAND_NOISE_GAIN STRUCTURE_MIN NOISE_MIN_PAIRS NOISE_CROP_PX TILE_TARGET_UM TILE_MIN_PX"
BLOCK_MD5="9cf10db34e9bad2860c1690d9aa8dd39"
# FluoroMAP's Shared scripts/Correlation.groovy, whose body this helper's is
GROOVY_SHA256="0bc4a234aac88fdd62e108888527dababeed05d0a8474d852f4e7749e4554c8c"

# The functions the two programs share but write differently. Every other
# function both define is one text.
BETWEEN_DIFFER="AppendDocRow AskCorrections CancelRun EndWindow NameOutputs ReadScripted RecordSkip StartWriting"
# The functions that end a run by exit itself: the run's root, read before
# the open-image check, the check and the two ends every other exit goes
# through, the two ends that close SHOC's images first (CancelRun, many's
# StopKept), and two texts that are not SHOC's to change, the measurement
# block's FullFieldCorrelate and Setup's ScriptedChoiceReply, many's, whose exits
# are a lost correlation helper and a harness's answers run out
EXIT_DIRECT="ProgramRoot RefuseIfImagesOpen Refuse EndQuietly CancelRun StopKept FullFieldCorrelate ScriptedChoiceReply"
# The open-image refusal's words, the same in the launcher and both programs
OPEN_WORDS=('var OPEN_TITLES_SHOWN = 5;'
	'var OPEN_IMAGES_WORDS = PLUGIN_NAME + " closes open images without saving them.\nSave and close your images, then run " + PLUGIN_NAME + " again.";'
	'"An image is open in Fiji"' '" images are open in Fiji"' '"\n  and "' '" more"' 'Untitled')

#----------------------------------------------------------------------------
# Bookkeeping
#----------------------------------------------------------------------------

CHECKS=(); RESULTS=(); NOTES=()
record() { CHECKS+=("$CUR"); RESULTS+=("$1"); NOTES+=("$2"); printf '    => %s  %s\n' "$1" "$2"; }
pass()   { record PASS "$*"; }
fail()   { record FAIL "$*"; }
skip()   { record SKIP "$*"; }
run() {
	CUR="$1"
	local before=${#CHECKS[@]}
	printf '\n--- %s\n' "$CUR"
	"check_$CUR"
	[ ${#CHECKS[@]} -gt "$before" ] || record FAIL "the check recorded no result"
}
indent() { sed 's/^/      /'; }
inlist() { case " $2 " in *" $1 "*) return 0 ;; esac; return 1; }

# Every function a macro defines, one file per function in $2: the text from
# its "function Name(" line to the first line starting "}", the extraction
# FluoroMAP's verify.sh uses. A name defined twice keeps its first text.
split_functions() {
	mkdir -p "$2"
	awk -v dir="$2" '
		/^function [A-Za-z_][A-Za-z0-9_]*\(/ && cur == "" {
			n = $0; sub(/^function /, "", n); sub(/\(.*/, "", n)
			if (!(n in seen)) { seen[n] = 1; cur = n; print n > (dir "/.names") }
		}
		cur != "" { print > (dir "/" cur) }
		cur != "" && /^}/ { close(dir "/" cur); cur = "" }
	' "$1"
}

# The block's text: each var line stripped, then each
# function from its line to its closing brace, joined by line breaks, no break
# at the end. A closing line other than "}" alone is reported.
block_text() {
	awk -v vars="$BLOCK_VARS" -v fns="$BLOCK_FNS" '
		{ L[NR] = $0 }
		END {
			nv = split(vars, V, " "); nf = split(fns, F, " "); out = ""; sep = ""
			for (i = 1; i <= nv; i++) {
				hit = 0
				for (j = 1; j <= NR; j++) {
					if (match(L[j], "^[ \t]*var[ \t]+" V[i] "[ \t]*=[ \t]*[^;]+;")) {
						t = substr(L[j], RSTART, RLENGTH); sub(/^[ \t]+/, "", t); sub(/[ \t]+$/, "", t)
						out = out sep t; sep = "\n"; hit = 1; break
					}
				}
				if (!hit) print "missing: var " V[i] > "/dev/stderr"
			}
			for (i = 1; i <= nf; i++) {
				hit = 0
				for (j = 1; j <= NR; j++) {
					if (L[j] ~ ("^[ \t]*function[ \t]+" F[i] "[ \t]*[(]")) {
						t = L[j]
						for (k = j + 1; k <= NR && L[k] !~ /^}/; k++) t = t "\n" L[k]
						if (k > NR || L[k] != "}") print "closing line not \"}\" alone: " F[i] > "/dev/stderr"
						else t = t "\n}"
						out = out sep t; sep = "\n"; hit = 1; break
					}
				}
				if (!hit) print "missing: function " F[i] > "/dev/stderr"
			}
			printf "%s", out
		}' "$1"
}

#----------------------------------------------------------------------------
# The measurement
#----------------------------------------------------------------------------

# Guards the measurement: the block's hash in both programs
check_block() {
	local f h bad=0
	for f in "${PROGRAMS[@]}"; do
		h=$(block_text "$f" 2> "$TMP/block.err" | md5sum | cut -d' ' -f1)
		if [ -s "$TMP/block.err" ]; then indent < "$TMP/block.err"; bad=1; fi
		if [ "$h" = "$BLOCK_MD5" ]; then echo "$h  $f" | indent
		else echo "$h  $f  (wants $BLOCK_MD5)" | indent; bad=1; fi
	done
	[ $bad = 0 ] && pass "the ten functions and twelve constants hash to $BLOCK_MD5" \
	             || fail "the measurement block has changed (above): stop, it is the measurement the benchmark ran"
}

check_between() {
	split_functions "$MANY" "$TMP/fn/m2"; split_functions "$SINGLE" "$TMP/fn/s2"
	local name n=0 same=0 bad=0
	while IFS= read -r name; do
		[ -f "$TMP/fn/m2/$name" ] || continue
		n=$((n + 1))
		if inlist "$name" "$BETWEEN_DIFFER"; then
			cmp -s "$TMP/fn/m2/$name" "$TMP/fn/s2/$name" && { echo "$name is named different but is one text: take it off the list" | indent; bad=1; }
			continue
		fi
		if cmp -s "$TMP/fn/m2/$name" "$TMP/fn/s2/$name"; then same=$((same + 1))
		else echo "$name differs between the programs" | indent; bad=1; fi
	done < "$TMP/fn/s2/.names"
	[ $bad = 0 ] && pass "$same of $n functions both programs define are one text, $(echo $BETWEEN_DIFFER | awk '{ print NF }') differ by design" \
	             || fail "a shared function differs between the programs (above): copy the edit to both, or name it in BETWEEN_DIFFER"
}

# Guards the correlation helper: FluoroMAP's, with only its class renamed, so
# a Fiji holding both has no two classes of one name
check_groovy() {
	local n h
	n=$(grep -c "$CLASS" "$GROOVY")
	if [ "$n" != 1 ]; then fail "$GROOVY names $CLASS $n times, not once"; return; fi
	sed "s/$CLASS/$FM_CLASS/" "$GROOVY" > "$TMP/groovy.norm"
	h=$(sha256sum "$TMP/groovy.norm" | cut -d' ' -f1)
	if [ "$h" = "$GROOVY_SHA256" ]; then pass "with the class name put back, hashes to FluoroMAP's ($GROOVY_SHA256)"
	else fail "with the class name put back, $h, not FluoroMAP's $GROOVY_SHA256"; fi
}

#----------------------------------------------------------------------------
# The text of the programs and scripts
#----------------------------------------------------------------------------

check_brackets_balance() {
	local out
	out=$(awk '
		FNR == 1 { if (prev != "") report(); prev = FILENAME; ob = cb = op = cp = 0 }
		{ ob += gsub(/\{/, "{"); cb += gsub(/\}/, "}"); op += gsub(/\(/, "("); cp += gsub(/\)/, ")") }
		function report() { if (ob != cb) print "braces " ob " open / " cb " close  " prev; if (op != cp) print "parens " op " open / " cp " close  " prev }
		END { if (prev != "") report() }' "${PROGRAMS[@]}")
	if [ -z "$out" ]; then pass "both programs, braces and parens balanced"
	else printf '%s\n' "$out" | indent; fail "unbalanced (above); a bracket inside a comment counts too"; fi
}

# The macro language keeps one of two definitions silently
check_duplicate_functions() {
	local out
	out=$(awk '
		/^function [A-Za-z_][A-Za-z0-9_]*\(/ { n = $0; sub(/^function /, "", n); sub(/\(.*/, "", n); c[FILENAME "\t" n]++ }
		END { for (k in c) if (c[k] > 1) print c[k] "x  " k }' "${PROGRAMS[@]}")
	if [ -z "$out" ]; then pass "no program defines a function twice"
	else printf '%s\n' "$out" | indent; fail "duplicate definitions (above)"; fi
}

# A raw line break inside a string literal loads and fails only when its line
# runs (rulebook, *The parser*)
check_unclosed_strings() {
	local prog out
	prog="$TMP/scan.awk"
	cat > "$prog" <<'EOF'
FNR == 1 { inblock = 0 }
{ line = $0; n = length(line); i = 1
  while (i <= n) { c = substr(line, i, 1); d = substr(line, i, 2)
    if (inblock) { if (d == "*/") { inblock = 0; i += 2; continue } i++; continue }
    if (instr) { if (c == "\\") { i += 2; continue } if (c == q) { instr = 0 } i++; continue }
    if (d == "/*") { inblock = 1; i += 2; continue }
    if (d == "//") break
    if (c == "\"" || c == "'") { instr = 1; q = c }
    i++ }
  if (instr) { print FILENAME ":" FNR ": " substr(line, 1, 120); instr = 0 } }
EOF
	out=$(awk -f "$prog" "${PROGRAMS[@]}")
	if [ -z "$out" ]; then pass "no line ends inside a string literal"
	else printf '%s\n' "$out" | indent; fail "a string literal runs off the end of its line (above)"; fi
}

# The rulebook's lint: its ERRORs fail here
check_ijm_lint() {
	local out
	if ! command -v gawk >/dev/null; then fail "no gawk: the lint cannot run"; return; fi
	out=$(gawk -v warn=0 -f "IJM lint.awk" "${PROGRAMS[@]}")
	if [ -z "$out" ]; then pass "both programs, no lint ERROR"
	else printf '%s\n' "$out" | cut -c1-220 | indent; fail "$(printf '%s\n' "$out" | grep -c .) lint ERRORs (above; each names its rulebook entry)"; fi
}

# newArray decides its type from its first value, and cannot tell what one of the
# programs' own functions returns, so it wants a number: a function that returns
# a string there stops the run ("Numeric return value expected"). Assign first
check_newarray_lead() {
	local out
	out=$(gawk '
FNR == 1 { file++ }
file == 1 && match($0, /^function ([A-Za-z_][A-Za-z0-9_]*)\(/, m) { own[m[1]] = 1 }
file >= 2 { code = $0; sub(/\/\/.*/, "", code)
  while (match(code, /newArray\( *([A-Za-z_][A-Za-z0-9_]*) *\(/, m)) {
    if (m[1] in own) print FILENAME ":" FNR ": newArray( " m[1] "(...) ...: " substr($0, 1, 120)
    code = substr(code, RSTART + RLENGTH) } }
' <(cat "${PROGRAMS[@]}") "${PROGRAMS[@]}" 2>&1)
	if [ -z "$out" ]; then pass "no newArray starts with a call on the programs' own functions"
	else printf '%s\n' "$out" | indent; fail "a newArray starts with an own function's answer (above): assign it first"; fi
}

# No CR byte in the code: an editor that writes CRLF rewrites every line of a
# copied block at once
check_cr_bytes() {
	local out cr=$'\r'
	out=$(grep -lU "$cr" "${PROGRAMS[@]}" "${SCRIPTS[@]}" "$GROOVY" plugins.config)
	if [ -z "$out" ]; then pass "no CR bytes in the programs, scripts, helper or menu entry"
	else printf '%s\n' "$out" | indent; fail "CR bytes in the files above"; fi
}

# The scripts are pure ASCII, written to Rhino and Nashorn alike
check_script_ascii() {
	local f c bad=0
	for f in "${SCRIPTS[@]}"; do
		c=$(LC_ALL=C tr -d '\000-\177' < "$f" | wc -c)
		[ "$c" -eq 0 ] || { echo "$c non-ASCII bytes  $f" | indent; bad=1; }
	done
	[ $bad -eq 0 ] && pass "${#SCRIPTS[@]} scripts, all ASCII" || fail "non-ASCII bytes (above)"
}

# ES5, the intersection of Rhino and Nashorn: no arrow function, let, const,
# template string or spread, outside comments. The engine check below parses
# each script in both engines, which is the proof; this names the line
check_script_es5() {
	local out
	out=$(awk '
		{ line = $0; sub(/\/\/.*$/, "", line) }
		line ~ /=>/ || line ~ /(^|[^A-Za-z0-9_$.])(let|const)[ \t]+[A-Za-z_$]/ || line ~ /`/ || line ~ /\.\.\.[A-Za-z_$]/ {
			print FILENAME ":" FNR ": " substr($0, 1, 120) }' "${SCRIPTS[@]}")
	if [ -z "$out" ]; then pass "${#SCRIPTS[@]} scripts, no ES6 shape outside comments"
	else printf '%s\n' "$out" | indent; fail "ES6 shapes (above): neither engine is sure to take them"; fi
}

# Every "Shared scripts/<file>" a program or the launcher names is here
check_script_paths() {
	local out
	out=$(grep -ohE 'Shared scripts/[A-Za-z0-9 ._-]+\.(js|groovy)' "${PROGRAMS[@]}" "$LAUNCHER" | LC_ALL=C sort -u \
		| while IFS= read -r p; do [ -f "$p" ] || echo "$p"; done)
	if [ -z "$out" ]; then pass "every script a program names is here"
	else printf '%s\n' "$out" | indent; fail "named but missing (above)"; fi
}

# The launcher ships with ROOT_OVERRIDE empty, and finds the installed layout
check_launcher() {
	local n
	n=$(grep -c '^var ROOT_OVERRIDE = "";$' "$LAUNCHER")
	if [ "$n" != 1 ]; then fail "ROOT_OVERRIDE is not one empty line: set it back to \"\" before shipping"
	elif ! grep -qF '"plugins/" + PLUGIN_NAME + "/"' "$LAUNCHER"; then fail "FindRoot does not look in plugins/<PLUGIN_NAME>/"
	else pass "ROOT_OVERRIDE is empty; FindRoot looks in plugins/$NAME/"; fi
}

# The name in one place per file: each program and the launcher define
# PLUGIN_NAME once, as plugins.config names the item, and no line of their code
# outside comments spells the name out, so a rename is plugins.config, those
# three lines and the launcher's file name
check_name_once() {
	local f bad=0 n stray
	for f in "${PROGRAMS[@]}" "$LAUNCHER"; do
		n=$(grep -cE "^[[:space:]]*var PLUGIN_NAME = \"$NAME\";\$" "$f")
		[ "$n" = 1 ] || { echo "$f: PLUGIN_NAME = \"$NAME\" defined $n times" | indent; bad=1; }
		stray=$(grep -nF "$NAME" "$f" | grep -vE '^[0-9]+:[[:space:]]*(//|/\*|\*)' | grep -v 'var PLUGIN_NAME = ')
		[ -z "$stray" ] || { echo "$f spells the name out in code:" | indent; printf '%s\n' "$stray" | head -n 5 | indent; bad=1; }
	done
	[ $bad = 0 ] && pass "\"$NAME\" is PLUGIN_NAME, once in each program and the launcher, as plugins.config names it" \
	             || fail "the name is not in one place (above)"
}

# NO RUN WITH AN IMAGE OPEN: close("*") discards unsaved changes without
# asking, so each program's run starts with RefuseIfImagesOpen, before anything
# is read, asked or opened, and the launcher checks before its first window, in
# the same words. Refuse and EndQuietly close only once that check passed, so
# only SHOC's own images, and every other function ends a run through them, but
# those EXIT_DIRECT names
check_open_images() {
	local f lab main fn first n w bad=0 direct=0
	for f in "${PROGRAMS[@]}"; do
		if [ "$f" = "$MANY" ]; then lab=many; main=ManyMain; else lab=single; main=SingleMain; fi
		split_functions "$f" "$TMP/fn/oi$lab"
		first=$(awk 'NR > 1 && !/^[[:space:]]*(\/\/|$)/ { print; exit }' "$TMP/fn/oi$lab/$main")
		[ "$first" = $'\tRefuseIfImagesOpen();' ] || { echo "$lab: $main does not start with RefuseIfImagesOpen(): $first" | indent; bad=1; }
		for fn in Refuse EndQuietly RefuseIfImagesOpen; do
			[ -f "$TMP/fn/oi$lab/$fn" ] || { echo "$lab: no function $fn" | indent; bad=1; }
		done
		for fn in Refuse EndQuietly; do
			[ -f "$TMP/fn/oi$lab/$fn" ] || continue
			n=$(grep -c 'close(' "$TMP/fn/oi$lab/$fn")
			if [ "$n" != 1 ] || ! grep -q '^	if (OnlyOwnImages == 1) close("\*");$' "$TMP/fn/oi$lab/$fn"; then
				echo "$lab: $fn does not close only once the check found no image open" | indent; bad=1
			fi
		done
		if [ -f "$TMP/fn/oi$lab/RefuseIfImagesOpen" ]; then
			grep -q 'close(' "$TMP/fn/oi$lab/RefuseIfImagesOpen" && { echo "$lab: RefuseIfImagesOpen closes an image" | indent; bad=1; }
			grep -q '^		OnlyOwnImages = 1;$' "$TMP/fn/oi$lab/RefuseIfImagesOpen" || { echo "$lab: RefuseIfImagesOpen never marks the images SHOC's own" | indent; bad=1; }
			grep -qF 'WindowManager.getIDList()' "$TMP/fn/oi$lab/RefuseIfImagesOpen" || { echo "$lab: RefuseIfImagesOpen does not count as close(\"*\") does" | indent; bad=1; }
		fi
		while IFS= read -r fn; do
			n=$(sed 's#//.*##' "$TMP/fn/oi$lab/$fn" | grep -cE '(^|[^A-Za-z0-9_.])exit\(')
			[ "$n" -gt 0 ] || continue
			if inlist "$fn" "$EXIT_DIRECT"; then direct=$((direct + n))
			else echo "$lab: $fn calls exit $n times, not Refuse or EndQuietly" | indent; bad=1; fi
		done < "$TMP/fn/oi$lab/.names"
	done
	first=$(awk '/^function Main\(\) \{/ { p = 1; next } p && !/^[[:space:]]*(\/\/|$)/ { print; exit }' "$LAUNCHER")
	[ "$first" = $'\tvar openWords = OpenImagesWords();' ] || { echo "$LAUNCHER: Main does not start with OpenImagesWords(): $first" | indent; bad=1; }
	grep -qF 'WindowManager.getIDList()' "$LAUNCHER" || { echo "$LAUNCHER: OpenImagesWords does not count as close(\"*\") does" | indent; bad=1; }
	for w in "${OPEN_WORDS[@]}"; do
		for f in "${PROGRAMS[@]}" "$LAUNCHER"; do
			grep -qF -- "$w" "$f" || { echo "$f lacks the open-image words' $w" | indent; bad=1; }
		done
	done
	[ $bad = 0 ] && pass "each run starts with the open-image check, the launcher's before its first window, in one set of words; Refuse and EndQuietly close only SHOC's own images, and only $(echo $EXIT_DIRECT | awk '{ print NF }') functions end a run by exit itself ($direct calls)" \
	             || fail "an image of the operator's could be closed, or a run could end leaving SHOC's own open (above)"
}

# AN IMAGEJ ZIP READ ONCE: Bio-Formats' ZIP reader decompresses a ZIP
# again for nearly every plane it reads. Every Bio-Formats read of a file in
# the programs (ZIP_READS_SINGLE, ZIP_READS_MANY) builds its script after
# ZipOnceCode, reads the name zipOnce gives (setId(zo.id)), ends in a finally
# (zipDone), and a read that fails says so first (zo.failed), so the TIFF it
# read is let go. Each open gives the image the ZIP's title, Location line and
# file name (zipAsZip) on the line before it is shown. No other setId is left
# in either program. The sampling verdict's reader and the acquisition check's
# are given zipOnce (Image metadata.js reads through it when it is there).
# THE HOLD: the TIFF is let go (ZipLetGo) as the first thing after the
# open-image check at a run's start, first in every end of a run (ZIP_ENDS),
# in OpenIndex when the image is refused and once an image opened whole is
# open, before an image opened whole is measured (AssessPass), moved and
# saved (PassB, SaveOutputs), and at each of PassB's images' ends, and the
# memory check counts the TIFF held as free (OpenRefusal). An image read a
# plane at a time reads from its TIFF held as long as it is open:
# OpenRefusal lets another file's TIFF go first (ZipKeepOnly), and lets the
# image's own go when it does not fit beside the image's one frame (ZipNeedIs,
# ShapeNeed), and zipOnce holds a TIFF, and zipDone keeps it, only when the
# TIFF as G1 holds it (zipHeapBytes, HeapArrayBytes' rule) and the need of the
# reads to come fit in the share of the memory left (zipFits). Then, without --quick, Checks/zip once check.js runs those
# scripts, as the programs build them, in both engines with Fiji's jars, on
# ImageJ ZIPs it makes in the temporary folder, from the ZIP itself and
# through zipOnce, compares the images and the header reads, and checks the
# hold: read again, let go, rewritten, failed, taken over, guarded
ZIP_READS_SINGLE="SeriesList OpenSeries SeriesCount ChannelMetadata SeriesShape OpenPlane ZStepMicrons FramesImage"
ZIP_READS_MANY="OpenSeries SeriesSizes ChannelMetadata SeriesShape OpenPlane ZStepMicrons FramesImage"
ZIP_ENDS_SINGLE="Refuse EndQuietly CancelRun EndWindow"
ZIP_ENDS_MANY="Refuse EndQuietly CancelRun StopKept EndWindow"
# The first code line of a function file after its first line, and the code
# lines just after and just before the first line holding a text
zip_first() { awk 'NR > 1 && !/^[ \t]*(\/\/.*)?$/ { print; exit }' "$1"; }
zip_after() { awk -v p="$2" 'f && !/^[ \t]*(\/\/.*)?$/ { print; exit } !f && index($0, p) { f = 1 }' "$1"; }
zip_before() { awk -v p="$2" 'index($0, p) { print last; exit } !/^[ \t]*(\/\/.*)?$/ { last = $0 }' "$1"; }
check_zip_once() {
	local f lab want fn g n m reads=0 bad=0 fu bfcp tmpw dir out last eng ran="" ends d go=0 meta="Shared scripts/Image metadata.js"
	for f in "${PROGRAMS[@]}"; do
		if [ "$f" = "$MANY" ]; then lab=many; want=$ZIP_READS_MANY; ends=$ZIP_ENDS_MANY; else lab=single; want=$ZIP_READS_SINGLE; ends=$ZIP_ENDS_SINGLE; fi
		split_functions "$f" "$TMP/fn/zo$lab"
		d="$TMP/fn/zo$lab"
		for fn in ZipHoldCode ZipOnceCode ZipLetGo ZipHeldBytes; do
			[ -f "$d/$fn" ] || { echo "$lab: no function $fn" | indent; bad=1; }
		done
		# Where the TIFF held is let go
		for fn in $ends; do
			[ "$(zip_first "$d/$fn")" = "	ZipLetGo();" ] || { echo "$lab: $fn does not let the TIFF held go first" | indent; bad=1; }
			go=$((go + 1))
		done
		if [ "$lab" = many ]; then g="$d/ManyMain"; else g="$d/SingleMain"; fi
		[ "$(zip_first "$g")" = "	RefuseIfImagesOpen();" ] && [ "$(zip_after "$g" 'RefuseIfImagesOpen();')" = "	ZipLetGo();" ] \
			&& [ "$(zip_after "$g" '	ZipLetGo();')" = "	ZipNeedIs(0);" ] \
			|| { echo "$lab: the run does not let a TIFF held go right after its open-image check, and count no need a run before left" | indent; bad=1; }
		[ "$(zip_after "$d/OpenIndex" 'if (OpenSkip != "") {')" = "		ZipLetGo();" ] || { echo "$lab: OpenIndex does not let the TIFF go when it refuses the image" | indent; bad=1; }
		[ "$(zip_after "$d/OpenIndex" 'oiOut = OpenSeries(')" = "	if (OpenedFrames != 1) ZipLetGo();" ] || { echo "$lab: OpenIndex does not let the TIFF go once an image opened whole is open" | indent; bad=1; }
		if [ "$lab" = many ]; then
			[ "$(zip_before "$d/AssessPass" 'AssessImage(ap);')" = "			if (OpenedFrames != 1) ZipLetGo();" ] || { echo "many: AssessPass measures an image opened whole with a TIFF held" | indent; bad=1; }
			[ "$(zip_after "$d/PassB" 'pbOut = OpenSeries(')" = "		if (OpenedFrames != 1) ZipLetGo();" ] || { echo "many: PassB moves and saves an image opened whole with a TIFF held" | indent; bad=1; }
			[ "$(zip_after "$d/PassB" 'for (pb = 0; pb < PathCount; pb++) {')" = "		ZipLetGo();" ] || { echo "many: PassB does not let the image before's TIFF go" | indent; bad=1; }
			[ "$(grep -v '^}$' "$d/PassB" | grep -vE '^[[:space:]]*(//.*)?$' | tail -n 1)" = "	ZipLetGo();" ] || { echo "many: PassB does not end by letting the TIFF go" | indent; bad=1; }
			grep -qF 'AgreementSource = OptionsSheetSource + "\n" + ZipOnceCode() + File.openAsString(liaMeta)' "$d/LoadImageAgreement" || { echo "many: the acquisition check's reader is not given zipOnce" | indent; bad=1; }
		else
			[ "$(zip_after "$d/SaveOutputs" 'soOut = OpenSeries(')" = "		if (OpenedFrames != 1) ZipLetGo();" ] || { echo "single: SaveOutputs moves and saves an image opened whole with a TIFF held" | indent; bad=1; }
		fi
		grep -qF 'orHeld = ZipHeldBytes();' "$d/OpenRefusal" && grep -qF 'if (orHeld > 0) orHeld = HeapArrayBytes(orHeld);' "$d/OpenRefusal" \
			&& grep -qF 'orHeld = MEMORY_SHARE * orHeld;' "$d/OpenRefusal" && grep -qF 'orFits = MemoryFits(ShapeNeed - orHeld);' "$d/OpenRefusal" \
			&& grep -qF 'if (MemoryHave >= 0) MemoryHave = MemoryHave + orHeld;' "$d/OpenRefusal" || { echo "$lab: the memory check does not count the TIFF held as free" | indent; bad=1; }
		# Another file's TIFF let go and the need unknown before the shape is read, the image's own
		# let go when it does not fit beside the one frame, and zipOnce and zipDone holding only what fits so
		# A ZIP listed unread (ZipAlonePaths) is let be before its shape is read
		[ "$(awk 'NR > 1 && !/^[ \t]*(\/\/.*)?$/' "$d/OpenRefusal" | head -n 2 | tr -d '\t\n')" = "ZipKeepOnly(orPath);ZipNeedIs(0);" ] \
			&& [ "$(zip_after "$d/OpenRefusal" 'if (indexOf(ZipAlonePaths, "|" + orPath + "|") >= 0) {' | tr -d '\t')" = "orWhy = ZipAloneRefusal(orPath);" ] \
			&& grep -qF 'SeriesShape(orPath, orSeries);' "$d/OpenRefusal" \
			|| { echo "$lab: OpenRefusal does not let another file's TIFF go, and count no need, before it reads the shape" | indent; bad=1; }
		grep -qF 'ZipNeedIs(ShapeNeed);' "$d/OpenRefusal" && [ "$(zip_after "$d/OpenRefusal" 'if (MemoryHave - orHeld < ShapeNeed) {' | tr -d '\t')" = "ZipLetGo();" ] \
			|| { echo "$lab: OpenRefusal does not let the image's TIFF go when it does not fit beside its one frame" | indent; bad=1; }
		# Every test whose failing refuses, lets go or reads from the ZIP is taken again after one collection
		[ "$(zip_before "$d/OpenRefusal" 'if (MemoryHave - orHeld < ShapeNeed) {' | tr -d '\t')" = "if (MemoryHave - orHeld < ShapeNeed) MemoryHave = ZipCollectedCanUse(orHeld);" ] \
			&& grep -qF '+ "    if (n <= 2147483000 && !zipFits(n, free, false)) free = zipCollect();\n"' "$d/ZipOnceCode" \
			&& grep -qF '+ "    if (!keep) keep = zipFits(zo.n, zipCollect(), true);\n"' "$d/ZipOnceCode" \
			&& grep -qF '+ "  sp.gc();\n"' "$d/ZipOnceCode" \
			&& grep -qF '+ "          free = zipCollect();\n"' "$d/ZipAloneRefusal" \
			&& grep -qF 'zcHave = MemoryCanUse(true);' "$d/ZipCollectedCanUse" \
			|| { echo "$lab: a ZIP's test that fails is not taken again after a collection" | indent; bad=1; }
		# A ZIP whose TIFF is not held, refused in its own words before any plane is read, and its list read only then
		grep -qF 'if (orHeld <= 0 || orLet == 1) orZip = ZipTiffBytes(orPath);' "$d/OpenRefusal" && [ "$(zip_after "$d/OpenRefusal" 'if (orZip > 0) {' | tr -d '\t')" = "OpenZipBytes = orZip;" ] \
			&& [ "$(zip_after "$d/TooLargeWords" 'if (OpenZipBytes > 0) {' | tr -d '\t')" = "tlOut = ZipTooLargeWords(tlWhat, tlName);" ] \
			|| { echo "$lab: OpenRefusal does not refuse a ZIP whose TIFF is not held in its own words" | indent; bad=1; }
		grep -qF "h.zip != String(Packages.java.lang.System.getProperty('channel.alignment.zip.keep'))) zipRelease();" "$d/ZipKeepOnly" \
			|| { echo "$lab: ZipKeepOnly does not let another file's TIFF go" | indent; bad=1; }
		grep -qF '"channel.alignment.zip.need", d2s(maxOf(0, znBytes), 0)' "$d/ZipNeedIs" && grep -qF '"channel.alignment.zip.share", d2s(MEMORY_SHARE, 6)' "$d/ZipNeedIs" \
			|| { echo "$lab: ZipNeedIs does not give the need and the memory check's share" | indent; bad=1; }
		grep -qF '+ "    if (n > 2147483000 || !zipFits(n, free, false)) return zo;\n"' "$d/ZipOnceCode" && grep -qF '+ "    keep = zipFits(zo.n, free, true);\n"' "$d/ZipOnceCode" \
			&& grep -qF '+ "  return held + need <= share * left;\n"' "$d/ZipOnceCode" && grep -qF '+ "  var left = inHeap ? free + held : free;\n"' "$d/ZipOnceCode" \
			&& grep -qF '+ "  if (g > 0 && b > g / 2) b = g * Math.ceil(b / g);\n"' "$d/ZipOnceCode" && grep -qF '+ "  var b = n + 16;\n"' "$d/ZipOnceCode" \
			&& ! grep -qF 'free / 3' "$d/ZipOnceCode" || { echo "$lab: zipOnce or zipDone holds a TIFF that does not fit, as G1 holds it, beside the reads to come" | indent; bad=1; }
		grep -qF 'ImageMetadataSource = "" + ZipOnceCode() + limSource;' "$d/LoadImageMetadata" || { echo "$lab: the sampling verdict's reader is not given zipOnce" | indent; bad=1; }
		n=$(grep -c 'setId(' "$f"); m=$(grep -c 'setId(zo\.id);' "$f")
		if [ "$n" != "$m" ] || [ "$n" != "$(echo $want | awk '{ print NF }')" ]; then
			echo "$lab: $n setId, $m of them setId(zo.id), wants one in each of $want" | indent; bad=1
		fi
		for fn in $want; do
			g="$TMP/fn/zo$lab/$fn"
			[ -f "$g" ] || { echo "$lab: no function $fn" | indent; bad=1; continue; }
			grep -q '^	[a-z][a-z]Code = "" + ZipOnceCode() + "' "$g" || { echo "$lab: $fn's script does not start with ZipOnceCode" | indent; bad=1; }
			grep -qF "+ \"var zo = zipOnce(Packages.java.lang.System.getProperty('channel.alignment." "$g" || { echo "$lab: $fn does not read its path through zipOnce" | indent; bad=1; }
			grep -qF 'setId(zo.id);' "$g" || { echo "$lab: $fn does not read the name zipOnce gives" | indent; bad=1; }
			[ "$(grep -cF 'finally { zipDone(zo); }' "$g")" = 1 ] || { echo "$lab: $fn does not end the read in a finally" | indent; bad=1; }
			grep -F 'finally { zipDone(zo); }' "$g" | grep -qF '"} catch (e) { zo.failed = true; ' || { echo "$lab: $fn does not let the TIFF go when the read fails" | indent; bad=1; }
			if inlist "$fn" "OpenSeries OpenPlane"; then
				awk '/zipAsZip\(imps\[0\], zo\);/ { a = NR } /imps\[0\]\.show\(\);/ { s = NR } END { exit !(a > 0 && s == a + 1) }' "$g" \
					|| { echo "$lab: $fn does not give the image the ZIP's title and file before showing it" | indent; bad=1; }
			fi
			reads=$((reads + 1))
		done
	done
	awk '/^\tfunction bfRead\(/ { f = 1 } f { print } f && /^\t}$/ { exit }' "$meta" > "$TMP/fn/bfRead"
	grep -qF 'reader.setId(zo.id);' "$TMP/fn/bfRead" && grep -qF 'if (viaZip) zipDone(zo);' "$TMP/fn/bfRead" && grep -qF 'zo.failed = true;' "$TMP/fn/bfRead" \
		&& [ "$(grep -c 'setId(' "$meta")" = 1 ] || { echo "$meta: bfRead does not read through zipOnce when it is there" | indent; bad=1; }
	if [ $QUICK = 0 ]; then
		find_java
		if [ "$JAVA_STATE" = ok ]; then
			fu="$FIJI_DIR"; command -v cygpath >/dev/null && fu=$(cygpath -m "$FIJI_DIR")
			bfcp="$fu/jars/*$CPSEP$fu/plugins/*"
			dir="$(pwd -W 2>/dev/null || pwd)/"
			mkdir -p "$TMP/zip"; tmpw="$TMP/zip/"
			command -v cygpath >/dev/null && tmpw="$(cygpath -m "$TMP/zip")/"
			for eng in Nashorn Rhino; do
				if [ $eng = Nashorn ]; then out=$(timeout 600 "$JRE" -Xmx1g -Djava.awt.headless=true -cp "$bfcp" org.openjdk.nashorn.tools.Shell "Checks/zip once check.js" -- "$dir" "$tmpw" 2>&1)
				else out=$(timeout 600 "$JRE" -Xmx1g -Djava.awt.headless=true -cp "$bfcp" org.mozilla.javascript.tools.shell.Main "Checks/zip once check.js" "$dir" "$tmpw" 2>&1); fi
				last=$(printf '%s\n' "$out" | grep -E '^(Nashorn|Rhino): [0-9]+ passed, [0-9]+ failed' | tail -1)
				echo "${last:-$eng: no result line}" | indent
				printf '%s\n' "$out" | grep -E '^  FAIL |rror' | head -n 10 | indent
				printf '%s\n' "$last" | grep -qE ' [1-9][0-9]* passed, 0 failed$' || bad=1
			done
			ran=", and on made ZIPs in both engines every image and header read the same from the ZIP and through zipOnce, the TIFF held read again, let go, read afresh when rewritten, failed or taken over, and neither held nor kept where it does not fit beside the reads to come"
		else
			echo "the scripts not run: $JAVA_STATE" | indent
		fi
	fi
	[ $bad = 0 ] && pass "an ImageJ ZIP is decompressed once for a file's reads in a row, in all $reads Bio-Formats reads and the metadata reader, each open given the ZIP's title and file, its TIFF let go in $go ends of a run, at a run's start, before an image opened whole is measured, moved and saved, held for an image read a plane at a time only beside its one frame, and counted free by the memory check$ran" \
	             || fail "a Bio-Formats read could decompress an ImageJ ZIP once per plane, open it other than as from the ZIP, or hold its TIFF where memory is needed (above)"
}

# One Plugins item, through Macro_Runner, naming the launcher
check_menu_entry() {
	local cfg run
	cfg="$(grep -v '^#' plugins.config | grep .)"
	run="$(printf '%s\n' "$cfg" | sed -n 's/.*ij\.plugin\.Macro_Runner("\([^"]*\)").*/\1/p')"
	if [ "$(printf '%s\n' "$cfg" | grep -c .)" != 1 ]; then fail "plugins.config must hold one entry"
	elif [ "$run" != "$NAME/$LAUNCHER" ]; then fail "the entry runs $run, not $NAME/$LAUNCHER"
	elif [ ! -f "$LAUNCHER" ]; then fail "the entry runs $LAUNCHER, which is not here"
	else pass "Plugins > $NAME runs plugins/$run"; fi
}

# The one move: in each program an image is moved only by MoveChannel,
# one text in both (check_between), the other Translate calls being the choice
# pictures' (ChoiceTile, FieldLayer) and the measurement's DifferenceNoise. The
# function that writes the aligned image (PassB, SaveOutputs) reads the Info
# the image opened with (OpenedInfo), moves by MoveChannel and saves by
# SaveAligned, which writes that Info back and SHOC's note into properties,
# and none of them takes a route that drops the Info: Duplicate,
# Merge Channels, Z Project
MOVE_TRANSLATE_OK="MoveChannel ChoiceTile FieldLayer DifferenceNoise"
check_move_one_place() {
	local f lab w fn need bad=0
	for f in "${PROGRAMS[@]}"; do
		if [ "$f" = "$MANY" ]; then lab=many; w=PassB; else lab=single; w=SaveOutputs; fi
		split_functions "$f" "$TMP/fn/mv$lab"
		while IFS= read -r fn; do
			grep -q 'run("Translate' "$TMP/fn/mv$lab/$fn" || continue
			inlist "$fn" "$MOVE_TRANSLATE_OK" || { echo "$lab: $fn translates an image outside MoveChannel" | indent; bad=1; }
		done < "$TMP/fn/mv$lab/.names"
		for need in OpenedInfo MoveChannel SaveAligned; do
			[ -f "$TMP/fn/mv$lab/$need" ] || { echo "$lab: no function $need" | indent; bad=1; continue; }
			grep -q "$need(" "$TMP/fn/mv$lab/$w" || { echo "$lab: $w does not call $need" | indent; bad=1; }
		done
		for fn in "$w" MoveChannel SaveAligned OpenedInfo; do
			[ -f "$TMP/fn/mv$lab/$fn" ] || continue
			grep -qE 'Merge Channels|Z Project|run\("Duplicate' "$TMP/fn/mv$lab/$fn" && { echo "$lab: $fn takes a route that drops the Info" | indent; bad=1; }
		done
		grep -qE 'run\("Translate|saveAs\(' "$TMP/fn/mv$lab/$w" && { echo "$lab: $w moves or saves the image itself, not through MoveChannel and SaveAligned" | indent; bad=1; }
		grep -q '^	setMetadata("Info", saInfo);$' "$TMP/fn/mv$lab/SaveAligned" || { echo "$lab: SaveAligned does not write back the Info as it opened" | indent; bad=1; }
		# An image read a plane at a time is moved by the same words, plane by plane as it is written
		[ "$(sed -n 2p "$TMP/fn/mv$lab/MoveChannel")" = '	run("Translate...", MoveOptions(mvX, mvY));' ] && [ "$(grep -c . "$TMP/fn/mv$lab/MoveChannel")" = 3 ] \
			|| { echo "$lab: MoveChannel does not move by MoveOptions' words alone" | indent; bad=1; }
		grep -qF "MoveText[" "$TMP/fn/mv$lab/$w" && grep -qF "] = MoveOptions(" "$TMP/fn/mv$lab/$w" && grep -qF "FramesImage(" "$TMP/fn/mv$lab/$w" \
			|| { echo "$lab: $w does not give FramesImage MoveOptions' words" | indent; bad=1; }
		grep -qF "IJ.run(one, 'Translate...', o);" "$TMP/fn/mv$lab/FramesImage" && [ "$(grep -c "Translate" "$TMP/fn/mv$lab/FramesImage")" = 1 ] \
			|| { echo "$lab: FramesImage moves a plane other than by Translate on the words it is given" | indent; bad=1; }
	done
	[ $bad = 0 ] && pass "images are moved only by MoveChannel's words (MoveOptions), in place or, read a plane at a time, as each plane is written (FramesImage), and written only by SaveAligned, with the Info they opened with" \
	             || fail "the move or the Info is not in one place (above)"
}

#----------------------------------------------------------------------------
# The script engines: each script parses in Rhino and in Nashorn, and each
# window's object has the calls the programs make
#----------------------------------------------------------------------------

find_java() {
	[ -n "$FIJI_DIR" ] || { JAVA_STATE="no Fiji given (set FIJI_DIR)"; return; }
	local fu="$FIJI_DIR" j
	command -v cygpath >/dev/null && fu=$(cygpath -u "$FIJI_DIR")
	mp() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }
	[ -d "$fu" ] || { JAVA_STATE="Fiji not found at $FIJI_DIR (set FIJI_DIR)"; return; }
	# Fiji's own, the first under java/ that runs on this system, since one Fiji
	# folder can hold several systems'; then JAVA_HOME's; then the PATH's
	JRE=""
	while IFS= read -r j; do
		"$j" -version >/dev/null 2>&1 </dev/null && { JRE="$j"; break; }
	done < <(find "$fu/java" \( -path '*/bin/java' -o -path '*/bin/java.exe' \) 2>/dev/null | LC_ALL=C sort
	         [ -n "${JAVA_HOME:-}" ] && ls "$JAVA_HOME/bin/java" "$JAVA_HOME/bin/java.exe" 2>/dev/null
	         command -v java)
	local nash rhino ij
	nash=$(ls "$fu"/jars/nashorn-core-*.jar 2>/dev/null | head -1)
	rhino=$(ls "$fu"/jars/rhino-*.jar 2>/dev/null | head -1)
	ij=$(ls "$fu"/jars/ij-*.jar 2>/dev/null | head -1)
	[ -n "$JRE" ] || { JAVA_STATE="no Java that runs here under $FIJI_DIR/java, in JAVA_HOME or on the PATH"; return; }
	if [ -z "$nash" ] || [ -z "$rhino" ] || [ -z "$ij" ]; then JAVA_STATE="no nashorn-core, rhino or ij jar in $FIJI_DIR/jars"; return; fi
	NCP="$(mp "$nash")"
	for j in "$fu"/jars/asm-*.jar; do NCP="$NCP$CPSEP$(mp "$j")"; done
	RHINO="$(mp "$rhino")"; IJJAR="$(mp "$ij")"
	JAVA_STATE=ok
}

check_engines() {
	if [ $QUICK = 1 ]; then skip "--quick"; return; fi
	find_java
	if [ "$JAVA_STATE" != ok ]; then skip "$JAVA_STATE"; return; fi
	local engines dir out last bad=0 eng
	engines="$TMP/engines.js"; dir="$(pwd -W 2>/dev/null || pwd)/"
	command -v cygpath >/dev/null && engines=$(cygpath -m "$engines")
	cat > "$TMP/engines.js" <<'EOF'
var args = arguments;
var engine = "" + args[0], dir = "" + args[1];
var passed = 0, failed = 0;
function read(p) { return "" + new java.lang.String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(p)), "UTF-8"); }
function ok(what) { passed++; }
function no(what) { failed++; print("  FAIL " + what); }
var files = ["" + args[2], "Shared scripts/Alignment choice.js", "Shared scripts/Options sheet.js", "Shared scripts/End of run.js", "Shared scripts/Offsets plot.js", "Shared scripts/Offsets windows.js", "Shared scripts/Image metadata.js", "Shared scripts/Sampling calculator.js", "Shared scripts/Image agreement.js", "Shared scripts/Corrections window.js", "Shared scripts/Program settings.js"];
for (var i = 0; i < files.length; i++) {
	try { new Function(read(dir + files[i])); ok(files[i]); } catch (e) { no(files[i] + " does not parse: " + e); }
}
// Each window's object, and the calls the programs and the launcher make on it
var mods = [
	["Shared scripts/Alignment choice.js", "AlignmentChoice", ["show", "savePicture", "build", "layout", "place", "render", "pictures", "fieldPicture", "resultAnswer", "closedAnswer", "defaultButton"]],
	["Shared scripts/Options sheet.js", "OptionsSheet", ["choice", "show", "size", "open", "await", "picture", "choicePicture"]],
	["Shared scripts/Corrections window.js", "Corrections", ["spec", "size", "open", "await", "picture", "lastLine"]],
	["Shared scripts/End of run.js", "EndOfRun", ["show"]],
	["Shared scripts/Offsets plot.js", "OffsetsPlot", ["image", "size", "range", "legendWords"]],
	["Shared scripts/Offsets windows.js", "OffsetsWindows", ["plotImage", "savePlot", "showPlot", "source", "sourcePicture", "load", "loadLast", "loadTyped", "check", "writeText", "parse", "find", "logRows"]],
	["Shared scripts/Image metadata.js", "ImageMetadata", ["read", "verdict", "detailsRows", "fromInfo", "formatOf"]],
	["Shared scripts/Sampling calculator.js", "SamplingCalculator", ["show", "picture", "scripted", "given"]],
	["Shared scripts/Image agreement.js", "ImageAgreement", ["offer", "record", "readChunk", "judge", "decide", "review"]],
	["Shared scripts/Program settings.js", "ProgramSettings", ["show", "picture", "build", "press", "check", "refusal", "read", "fileText", "patchText", "save", "path"]]
];
// The programs load the plot's script ahead of the windows', as one
var before = { "Shared scripts/Offsets windows.js": "Shared scripts/Offsets plot.js", "Shared scripts/Image agreement.js": "Shared scripts/Image metadata.js", "Shared scripts/Corrections window.js": "Shared scripts/Options sheet.js" };
for (var m = 0; m < mods.length; m++) {
	var obj = null;
	var lead = before[mods[m][0]] ? read(dir + before[mods[m][0]]) + "\n" : "";
	try { obj = eval(lead + read(dir + mods[m][0]) + "\n" + mods[m][1] + ";"); } catch (e2) { no(mods[m][1] + " does not load: " + e2); continue; }
	if (typeof obj !== "object" || obj === null) { no(mods[m][1] + " is " + typeof obj); continue; }
	for (var k = 0; k < mods[m][2].length; k++) {
		var f = mods[m][2][k];
		if (typeof obj[f] === "function") ok(mods[m][1] + "." + f); else no(mods[m][1] + "." + f + " is " + typeof obj[f]);
	}
}
// The offsets plot drawn headless in every kind, at its size, and saved as a
// PNG: random and Calculate with points, Apply with the run's points and
// without, a channel with none, and offsets far enough to widen the ticks
try {
	var OW = eval(read(dir + "Shared scripts/Offsets plot.js") + "\n" + read(dir + "Shared scripts/Offsets windows.js") + "\nOffsetsWindows;");
	var OP = eval("OffsetsPlot;");
	var sz = OP.size();
	var pts = { c: 2, label: "Channel 2 (GFP)", xs: [-1.2, -0.8, -1.05], ys: [0.9, 1.1, 1.0], mx: -1.05, my: 1.0, wx: -1, wy: 1, n: 3 };
	var none = { c: 3, label: "Channel 3", xs: [], ys: [], mx: 0, my: 0, wx: 0, wy: 0, n: 0 };
	var far = { c: 4, label: "Channel 4", xs: [], ys: [], mx: 0, my: 0, wx: 87, wy: -120, n: 0 };
	var cases = [["random", [pts, none]], ["calculate", [pts, none]], ["apply", [pts, none]], ["apply", [none, far]]];
	for (var q = 0; q < cases.length; q++) {
		var spec = { title: "t", note: "", warn: "", kind: cases[q][0], reference: "Channel 1", images: 3,
			channels: cases[q][1], buttons: ["Apply offsets", "Cancel"], scripted: "" };
		var img = OW.plotImage(spec, 1);
		if (img.getWidth() == sz[0] && img.getHeight() == sz[1]) ok("plot " + q); else no("plot " + cases[q][0] + " drawn " + img.getWidth() + " x " + img.getHeight() + ", not " + sz[0] + " x " + sz[1]);
		var png = java.io.File.createTempFile("shoc-plot", ".png");
		var saved = "" + OW.savePlot(spec, png.getPath());
		var back = javax.imageio.ImageIO.read(png);
		png["delete"]();
		if (saved == "OK" && back != null && back.getWidth() == sz[0]) ok("plot saved " + q); else no("plot " + cases[q][0] + " saved as " + saved);
	}
} catch (e3) { no("the offsets plot does not draw: " + e3); }
// The corrections window: greyed from the header, its
// Proceed off until a correction is ticked, drawn headless in every state
try {
	var CW = eval(read(dir + "Shared scripts/Options sheet.js") + "\n" + read(dir + "Shared scripts/Corrections window.js") + "\nCorrections;");
	var OS = eval("OptionsSheet;");
	var info = function(c, t, at) { return { title: "t", name: "a.czi", holds: "h", channels: c, frames: t, last: null, at: at, refuse: "", scripted: "" }; };
	var none = { channels: false, drift: false, offset: -1 };
	var cases2 = [[3, 12, none, "", ""], [1, 12, none, "cannot", ""], [3, 1, none, "", "cannot"], [1, 1, none, "cannot", "cannot"],
		[3, 12, { channels: true, drift: true, offset: 0 }, "", ""]];
	for (var q2 = 0; q2 < cases2.length; q2++) {
		var c2 = cases2[q2];
		var sp = CW.spec(info(c2[0], c2[1], c2[2]));
		var M2 = OS.model(sp);
		var nothing = (c2[0] < 2 && c2[1] < 2);
		if (sp.rows[0].needs == c2[3] && sp.rows[2].needs == c2[4] && (sp.banner != "") == nothing) ok("corrections greying " + q2);
		else no("corrections " + c2[0] + " channels, " + c2[1] + " frames: greyed " + sp.rows[0].needs + "/" + sp.rows[2].needs + ", banner [" + sp.banner + "]");
		var live = OS.needsMet(M2, M2.buttons[0].needs);
		var want = (c2[2].channels === true || c2[2].drift === true);
		if (live == want) ok("corrections Proceed " + q2); else no("corrections Proceed live " + live + " with " + JSON.stringify(c2[2]));
		var png2 = java.io.File.createTempFile("shoc-corr", ".png");
		var drawn = "" + CW.picture(info(c2[0], c2[1], c2[2]), png2.getPath());
		var back2 = javax.imageio.ImageIO.read(png2);
		png2["delete"]();
		if (drawn == "OK" && back2 != null && back2.getWidth() > 200) ok("corrections drawn " + q2); else no("corrections window drawn as " + drawn);
	}
	if (CW.lastLine(null) == "" && CW.lastLine({ when: "w", from: "C:/x/Beads/" }) == "Last calculated w, from Beads") ok("last line");
	else no("the last calculated line reads " + CW.lastLine({ when: "w", from: "C:/x/Beads/" }));
	var named = CW.spec(info(3, 1, none));
	if (named.title == "t: a.czi" && named.note == "h") ok("the image named in the title"); else no("corrections titled [" + named.title + "], note [" + named.note + "]");
	var pngC = java.io.File.createTempFile("shoc-choice", ".png");
	var drawnC = "" + OS.choicePicture({ title: "t", note: "", refuse: "r", choices: [{ label: "Choose image", note: "n" }], scripted: "" }, pngC.getPath());
	pngC["delete"]();
	if (drawnC == "OK") ok("one button drawn"); else no("a window of one button drawn as " + drawnC);
} catch (e4) { no("the corrections window does not draw: " + e4); }
// The launcher's open-image check: with nothing open it says nothing,
// and batch-mode images, which close("*") sees, are named in the programs' words,
// the first five and then a count of the rest
try {
	var Interp = Packages.ij.macro.Interpreter;
	var OIW = eval(read(dir + args[2]).replace(/\nMain\(\);\s*$/, "\n") + "\nOpenImagesWords;");
	var tail = "\n \nSHOC image alignment closes open images without saving them.\nSave and close your images, then run SHOC image alignment again.";
	if ("" + OIW() === "") ok("no image open"); else no("with no image open the launcher says " + OIW());
	try { Interp.setBatchMode(true); } catch (eb) { Interp.batchMode = true; }
	var held = [];
	var hold = function(title) { var im = new Packages.ij.ImagePlus(title, new Packages.ij.process.ByteProcessor(8, 8)); Interp.addBatchModeImage(im); held.push(im); };
	hold("cells 1.tif");
	var one = "" + OIW();
	if (one === "An image is open in Fiji:\n  cells 1.tif" + tail) ok("one image open"); else no("one image open: [" + one + "]");
	for (var h = 2; h <= 7; h++) hold("cells " + h + ".tif");
	var seven = "" + OIW();
	if (seven === "7 images are open in Fiji:\n  cells 1.tif\n  cells 2.tif\n  cells 3.tif\n  cells 4.tif\n  cells 5.tif\n  and 2 more" + tail) ok("seven images open");
	else no("seven images open: [" + seven + "]");
	try { for (var r = 0; r < held.length; r++) Interp.removeBatchModeImage(held[r]); } catch (er) { }
} catch (e5) { no("the launcher's open-image check: " + e5); }
print(engine + ": " + passed + " passed, " + failed + " failed");
EOF
	for eng in Nashorn Rhino; do
		if [ $eng = Nashorn ]; then out=$(timeout 300 "$JRE" -Djava.awt.headless=true -cp "$NCP$CPSEP$IJJAR" org.openjdk.nashorn.tools.Shell "$engines" -- Nashorn "$dir" "$LAUNCHER" 2>&1)
		else out=$(timeout 300 "$JRE" -Djava.awt.headless=true -cp "$RHINO$CPSEP$IJJAR" org.mozilla.javascript.tools.shell.Main "$engines" Rhino "$dir" "$LAUNCHER" 2>&1); fi
		last=$(printf '%s\n' "$out" | grep -E '^(Nashorn|Rhino): [0-9]+ passed, [0-9]+ failed' | tail -1)
		echo "${last:-$eng: no result line}" | indent
		printf '%s\n' "$out" | grep -E '^  FAIL |rror' | head -n 10 | indent
		printf '%s\n' "$last" | grep -qE ' [1-9][0-9]* passed, 0 failed$' || bad=1
	done
	[ $bad = 0 ] && pass "every script parses in both engines; every window has the calls made on it; the plot draws in every kind; the corrections window greys from the header and draws in every state; the launcher names open images" \
	             || fail "a script fails in an engine (above)"
}

# THE INFO KEPT: Checks/info kept.js runs the program's own write path
# (OpenedInfo, MoveChannel, SaveAligned, taken from the program by name)
# through ImageJ's macro interpreter in Fiji's Java, Align to integer and Align to decimal,
# on ImageJ TIFFs it makes in the temporary folder: each aligned TIFF's Info equals its
# source's line for line, its properties say what was done, its spot moved as
# told, and a z stack keeps its slices and z calibration with every slice moved.
# Not headless: ImageJ's dialogs, which a macro answers unseen, need a
# screen without Fiji's own headless patches
check_info_kept() {
	if [ $QUICK = 1 ]; then skip "--quick"; return; fi
	find_java
	if [ "$JAVA_STATE" != ok ]; then skip "$JAVA_STATE"; return; fi
	local dir tmpw out last
	dir="$(pwd -W 2>/dev/null || pwd)/"
	mkdir -p "$TMP/info"; tmpw="$TMP/info/"
	command -v cygpath >/dev/null && tmpw="$(cygpath -m "$TMP/info")/"
	out=$(timeout 300 "$JRE" -Xmx1g -cp "$NCP$CPSEP$IJJAR" org.openjdk.nashorn.tools.Shell "Checks/info kept.js" -- "$dir" "$tmpw" "" 2>&1)
	last=$(printf '%s\n' "$out" | grep -E '^(PASS|FAIL) ' | tail -1)
	printf '%s\n' "$out" | grep -E '^  FAIL |rror' | head -n 10 | indent
	case "$last" in
		PASS*) pass "${last#PASS }" ;;
		*) fail "${last:-no result line}: an aligned image does not keep its Info as it opened" ;;
	esac
}

# THE ACQUISITION CHECK: Checks/agreement check.js, FluoroMAP's
# ported, in Nashorn and in Rhino: the comparison, the rows'
# words, judge and decide on a made-up folder, and the Image exclusion window
# built and pressed, never shown. Not headless, as the windows are built
check_agreement() {
	if [ $QUICK = 1 ]; then skip "--quick"; return; fi
	find_java
	if [ "$JAVA_STATE" != ok ]; then skip "$JAVA_STATE"; return; fi
	local dir tmpw out last bad=0 eng
	dir="$(pwd -W 2>/dev/null || pwd)/"
	mkdir -p "$TMP/agree"; tmpw="$TMP/agree/"
	command -v cygpath >/dev/null && tmpw="$(cygpath -m "$TMP/agree")/"
	for eng in Nashorn Rhino; do
		if [ $eng = Nashorn ]; then out=$(timeout 300 "$JRE" -Xmx1g -cp "$NCP$CPSEP$IJJAR" org.openjdk.nashorn.tools.Shell "Checks/agreement check.js" -- Nashorn "$dir" "$tmpw" 2>&1)
		else out=$(timeout 300 "$JRE" -Xmx1g -cp "$RHINO$CPSEP$IJJAR" org.mozilla.javascript.tools.shell.Main "Checks/agreement check.js" Rhino "$dir" "$tmpw" 2>&1); fi
		last=$(printf '%s\n' "$out" | grep -E '^(Nashorn|Rhino): [0-9]+ passed, [0-9]+ failed' | tail -1)
		echo "${last:-$eng: no result line}" | indent
		printf '%s\n' "$out" | grep -E '^  FAIL |rror' | head -n 10 | indent
		printf '%s\n' "$last" | grep -qE ' [1-9][0-9]* passed, 0 failed$' || bad=1
	done
	[ $bad = 0 ] && pass "the comparison, judge, decide and the Image exclusion window, in both engines" \
	             || fail "the acquisition check fails in an engine (above)"
}

# THE MICROSCOPE TYPES: Checks/microscope check.js, in Nashorn and in
# Rhino: Spinning disk beside Widefield and Confocal, each type's rule set in
# one place, the verdict, the reader on made-up CZI and ND2 Infos in real
# TIFFs, a light sheet read as Widefield, the details' columns, and the
# calculator's three buttons built and pressed, never shown. Brightfield: the reader's rule against the
# programs' own, the brightfield rule, Channel_Type, and the calculator's Type
# beside each name. Not headless, as the calculator is built
check_microscopes() {
	if [ $QUICK = 1 ]; then skip "--quick"; return; fi
	find_java
	if [ "$JAVA_STATE" != ok ]; then skip "$JAVA_STATE"; return; fi
	local dir tmpw out last bad=0 eng
	dir="$(pwd -W 2>/dev/null || pwd)/"
	mkdir -p "$TMP/micro"; tmpw="$TMP/micro/"
	command -v cygpath >/dev/null && tmpw="$(cygpath -m "$TMP/micro")/"
	for eng in Nashorn Rhino; do
		if [ $eng = Nashorn ]; then out=$(timeout 300 "$JRE" -Xmx1g -cp "$NCP$CPSEP$IJJAR" org.openjdk.nashorn.tools.Shell "Checks/microscope check.js" -- Nashorn "$dir" "$tmpw" 2>&1)
		else out=$(timeout 300 "$JRE" -Xmx1g -cp "$RHINO$CPSEP$IJJAR" org.mozilla.javascript.tools.shell.Main "Checks/microscope check.js" Rhino "$dir" "$tmpw" 2>&1); fi
		last=$(printf '%s\n' "$out" | grep -E '^(Nashorn|Rhino): [0-9]+ passed, [0-9]+ failed' | tail -1)
		echo "${last:-$eng: no result line}" | indent
		printf '%s\n' "$out" | grep -E '^  FAIL |^    read |rror' | head -n 10 | indent
		printf '%s\n' "$last" | grep -qE ' [1-9][0-9]* passed, 0 failed$' || bad=1
	done
	[ $bad = 0 ] && pass "Spinning disk beside Widefield and Confocal, and brightfield's rule as the programs define brightfield: rules, verdict, reader, details and the calculator, in both engines" \
	             || fail "the microscope types fail in an engine (above)"
}

# PROGRAM SETTINGS: Checks/program settings check.js, in Nashorn and in
# Rhino: the window (Shared scripts/Program settings.js) against both programs'
# reader, run through ImageJ's macro interpreter. Every setting's rule, taken
# and refused at each edge, the same answer in the same words in the window and
# in both programs; the defaults one set of numbers, the measured constants'
# own; Save read back by each program, and the record's lines; a refused value
# said in red and nothing written; Restore defaults and Cancel writing nothing;
# files with bad values, CRLF and a key twice, shown and used at the defaults,
# a Save over them keeping the last calculated offsets; a harness's config
# read, none written; and ImageJ's preferences folder, the window's and the
# programs', the defaults file byte for byte. The first window's Program
# settings left of the bead button, opening its window without answering, and
# both windows drawn. user.home is a folder in TMP, so ImageJ's preferences
# folder is one made here. Not headless, as the windows are built
check_settings() {
	if [ $QUICK = 1 ]; then skip "--quick"; return; fi
	find_java
	if [ "$JAVA_STATE" != ok ]; then skip "$JAVA_STATE"; return; fi
	local dir tmpw out last bad=0 eng
	dir="$(pwd -W 2>/dev/null || pwd)/"
	for eng in Nashorn Rhino; do
		rm -rf "$TMP/set$eng"; mkdir -p "$TMP/set$eng/home"; tmpw="$TMP/set$eng/"
		command -v cygpath >/dev/null && tmpw="$(cygpath -m "$TMP/set$eng")/"
		if [ $eng = Nashorn ]; then out=$(timeout 300 "$JRE" -Xmx1g "-Duser.home=${tmpw}home" -cp "$NCP$CPSEP$IJJAR" org.openjdk.nashorn.tools.Shell "Checks/program settings check.js" -- Nashorn "$dir" "$tmpw" 2>&1)
		else out=$(timeout 300 "$JRE" -Xmx1g "-Duser.home=${tmpw}home" -cp "$RHINO$CPSEP$IJJAR" org.mozilla.javascript.tools.shell.Main "Checks/program settings check.js" Rhino "$dir" "$tmpw" 2>&1); fi
		last=$(printf '%s\n' "$out" | grep -E '^(Nashorn|Rhino): [0-9]+ passed, [0-9]+ failed' | tail -1)
		echo "${last:-$eng: no result line}" | indent
		printf '%s\n' "$out" | grep -E '^  FAIL |rror' | head -n 10 | indent
		printf '%s\n' "$last" | grep -qE ' [1-9][0-9]* passed, 0 failed$' || bad=1
	done
	[ $bad = 0 ] && pass "Program settings: every rule at its edges, the same words in the window and both programs, Save read back by both, refusals, Restore defaults, bad files and the last offsets kept, one settings file for the window and the programs, and the button left of the bead button, in both engines" \
	             || fail "Program settings fail in an engine (above)"
}

# THE SPEC OPTIONS: Checks/spec
# options check.js, in Nashorn and in Rhino: Program settings on another
# program's file (its keys, ConfigPatch's rule, the lines), the Resampling
# calculator opened filled for given channels, names and pixel size, and the
# bead calculation as an offsets source, each built and drawn, never shown.
# Not headless, as the windows are built
check_options() {
	if [ $QUICK = 1 ]; then skip "--quick"; return; fi
	find_java
	if [ "$JAVA_STATE" != ok ]; then skip "$JAVA_STATE"; return; fi
	local dir tmpw out last bad=0 eng
	dir="$(pwd -W 2>/dev/null || pwd)/"
	for eng in Nashorn Rhino; do
		rm -rf "$TMP/opt$eng"; mkdir -p "$TMP/opt$eng"; tmpw="$TMP/opt$eng/"
		command -v cygpath >/dev/null && tmpw="$(cygpath -m "$TMP/opt$eng")/"
		if [ $eng = Nashorn ]; then out=$(timeout 300 "$JRE" -Xmx1g -cp "$NCP$CPSEP$IJJAR" org.openjdk.nashorn.tools.Shell "Checks/spec options check.js" -- Nashorn "$dir" "$tmpw" 2>&1)
		else out=$(timeout 300 "$JRE" -Xmx1g -cp "$RHINO$CPSEP$IJJAR" org.mozilla.javascript.tools.shell.Main "Checks/spec options check.js" Rhino "$dir" "$tmpw" 2>&1); fi
		last=$(printf '%s\n' "$out" | grep -E '^(Nashorn|Rhino): [0-9]+ passed, [0-9]+ failed' | tail -1)
		echo "${last:-$eng: no result line}" | indent
		printf '%s\n' "$out" | grep -E '^  FAIL |^    (got|want) |rror' | head -n 12 | indent
		printf '%s\n' "$last" | grep -qE ' [1-9][0-9]* passed, 0 failed$' || bad=1
	done
	[ $bad = 0 ] && pass "the spec options FluoroMAP opens the windows with: another program's settings file, keys, ConfigPatch's rule and lines, the calculator filled for given channels, names and pixel size, and the bead calculation as an offsets source, in both engines" \
	             || fail "the spec options fail in an engine (above)"
}

# Guards the memory and disk checks: FluoroMAP Setup's memory and disk
# functions in both programs, its share and spare, SHOC's own measured needs, each large
# array counted as G1 holds it, from a region size read once a run, every open
# of an image after OpenRefusal in the same function, so no image is opened
# whole before its z, t and memory are read, and the disk checked in
# StartWriting before anything there is written or deleted
MEMORY_PORTED="MemoryCanUse MemoryFits PhysicalMemoryBytes DiskFreeBytes BytesWords MemoryAdvice PixelTypeBytes"
check_memory_checks() {
	local f lab fn bad=0 v first opens
	for f in "${PROGRAMS[@]}"; do
		if [ "$f" = "$MANY" ]; then lab=many; else lab=single; fi
		split_functions "$f" "$TMP/fn/mem$lab"
		for fn in $MEMORY_PORTED SeriesShape HeapRegionBytes HeapArrayBytes FastSize ImageNeedBytes OpenRefusal TooLargeWords DiskRefusal EarlierWrittenBytes; do
			[ -f "$TMP/fn/mem$lab/$fn" ] || { echo "$lab: no function $fn" | indent; bad=1; }
		done
		for v in 'MEMORY_SHARE = 0.9' 'MemoryHave = -1' 'DISK_SPARE = 1073741824' 'NEED_OPEN = ' 'NEED_OPEN_PLANES = ' 'NEED_WRITE = ' 'NEED_WRITE_F32 = ' 'NEED_READ_PLANES = ' 'NEED_MEASURE = ' 'NEED_MEASURE_MB = ' 'NEED_PAIR_F32 = ' 'NEED_CORR = ' 'NEED_SERIES_CORR = ' 'NEED_SERIES_MB = ' 'NEED_REGIONS = ' 'HeapRegion = -2'; do
			grep -q "^	var $v" "$f" || { echo "$lab: no var $v" | indent; bad=1; }
		done
		# The region read once a run, only under G1, nothing rounded when it does not read
		[ -f "$TMP/fn/mem$lab/HeapRegionBytes" ] && {
			[ "$(sed -n 2p "$TMP/fn/mem$lab/HeapRegionBytes")" = "	if (HeapRegion > -2) return HeapRegion;" ] || { echo "$lab: HeapRegionBytes reads the region more than once a run" | indent; bad=1; }
			grep -qF "getVMOption('UseG1GC')" "$TMP/fn/mem$lab/HeapRegionBytes" && grep -qF "getVMOption('G1HeapRegionSize')" "$TMP/fn/mem$lab/HeapRegionBytes" \
				&& grep -qF 'if (isNaN(HeapRegion) || HeapRegion < 0) HeapRegion = 0;' "$TMP/fn/mem$lab/HeapRegionBytes" || { echo "$lab: HeapRegionBytes does not read G1's region, or 0 when it does not read" | indent; bad=1; }
		}
		[ -f "$TMP/fn/mem$lab/ImageNeedBytes" ] && {
			grep -qF 'inPlane = HeapArrayBytes(inPlaneBytes);' "$TMP/fn/mem$lab/ImageNeedBytes" && grep -qF 'inF32 = HeapArrayBytes(inW * inH * 4);' "$TMP/fn/mem$lab/ImageNeedBytes" \
				&& grep -qF 'inRoom = NEED_REGIONS * HeapRegionBytes();' "$TMP/fn/mem$lab/ImageNeedBytes" || { echo "$lab: ImageNeedBytes does not count the arrays as G1 holds them" | indent; bad=1; }
		}
		opens=0
		while IFS= read -r fn; do
			[ "$fn" = OpenSeries ] && continue
			first=$(grep -n 'OpenSeries(' "$TMP/fn/mem$lab/$fn" | head -n 1 | cut -d: -f1)
			[ -n "$first" ] || continue
			opens=$((opens + 1))
			v=$(grep -n 'OpenRefusal(' "$TMP/fn/mem$lab/$fn" | head -n 1 | cut -d: -f1)
			if [ -z "$v" ] || [ "$v" -ge "$first" ]; then echo "$lab: $fn opens an image before OpenRefusal reads its z, t and memory" | indent; bad=1; fi
		done < "$TMP/fn/mem$lab/.names"
		[ "$opens" -gt 0 ] || { echo "$lab: no function opens an image" | indent; bad=1; }
		# The slice measured, which ImageJ's Undo keeps, let go after the close that starts each image's writing
		if [ "$lab" = many ]; then w=PassB; p='pbSkip = OpenRefusal('; else w=SaveOutputs; p='soSkip = OpenRefusal('; fi
		grep -qF "eval(\"script\", \"Packages.ij.Undo.reset(); '';\");" "$TMP/fn/mem$lab/UndoLetGo" \
			&& awk -v p="$p" '/^\t+close\("\*"\);$/ { c = NR } /^\t+UndoLetGo\(\);$/ { if (c == NR - 1) u = NR } index($0, p) { o = NR; exit } END { exit !(u > 0 && u < o) }' "$TMP/fn/mem$lab/$w" \
			|| { echo "$lab: $w does not let ImageJ's Undo, the slice measured, go after its close and before the memory check" | indent; bad=1; }
		first=$(grep -nE 'MakeFolders\(|RemoveEarlier\(' "$TMP/fn/mem$lab/StartWriting" | head -n 1 | cut -d: -f1)
		v=$(grep -n 'DiskRefusal(' "$TMP/fn/mem$lab/StartWriting" | head -n 1 | cut -d: -f1)
		if [ -z "$v" ] || [ -z "$first" ] || [ "$v" -ge "$first" ]; then echo "$lab: StartWriting does not check the disk before it writes" | indent; bad=1; fi
		echo "$lab: $opens functions open an image, each after OpenRefusal" | indent
	done
	[ $bad = 0 ] && pass "Setup's memory and disk functions in both programs, the arrays counted as G1 holds them, every open after OpenRefusal, the slice measured let go before writing, the disk checked before writing" \
	             || fail "the memory and disk checks are not whole (above)"
}

# Guards z stacks. In the text, both programs: a z stack's
# functions are there; OpenIndex cuts a stack to its sharpest slice
# (SlicePlane) after it opens it, so the measurement is only ever handed a
# plane; SlicePlane cuts one slice, every channel, never a channel's whole
# stack; the slice score is FluoroMAP's per-slice measure, in SharpestInFrame,
# which SharpestSlice runs on frame 1; and the write path
# moves every slice, MoveChannel inside a loop over the slices. Then, without
# --quick, Checks/z stack check.js runs the functions themselves on stacks it
# makes: the refusals, every slice score against its own Find Edges, the pick,
# the tie, the plane cut, the words and the shifts' columns
ZSTACK_FNS="KindRefusal AllocateSlices SharpestSlice SharpestInFrame SliceChannels SlicePlane ZStepMicrons StepText StackWords KindSentence SliceMeasuredWords SliceSetWords SharpestWords StackColumns CountCell"
check_zstacks() {
	local f lab fn bad=0 w first v ops want out last
	for f in "${PROGRAMS[@]}"; do
		if [ "$f" = "$MANY" ]; then lab=many; w=PassB; else lab=single; w=SaveOutputs; fi
		split_functions "$f" "$TMP/fn/z$lab"
		for fn in $ZSTACK_FNS; do
			[ -f "$TMP/fn/z$lab/$fn" ] || { echo "$lab: no function $fn" | indent; bad=1; }
		done
		[ -f "$TMP/fn/z$lab/SlicePlane" ] || continue
		first=$(grep -n 'OpenSeries(' "$TMP/fn/z$lab/OpenIndex" | head -n 1 | cut -d: -f1)
		v=$(grep -n 'SlicePlane(' "$TMP/fn/z$lab/OpenIndex" | head -n 1 | cut -d: -f1)
		if [ -z "$v" ] || [ -z "$first" ] || [ "$v" -le "$first" ]; then echo "$lab: OpenIndex does not cut a stack to its slice after opening it" | indent; bad=1; fi
		grep -q 'duplicate slices=' "$TMP/fn/z$lab/SlicePlane" || { echo "$lab: SlicePlane does not cut one slice" | indent; bad=1; }
		grep -qE 'channels=|frames=|Z Project' "$TMP/fn/z$lab/SlicePlane" && { echo "$lab: SlicePlane takes more than one slice" | indent; bad=1; }
		grep -q 'ssBest = SharpestInFrame(ssIdx, 1, ssSet);' "$TMP/fn/z$lab/SharpestSlice" || { echo "$lab: SharpestSlice does not score frame 1 by SharpestInFrame" | indent; bad=1; }
		# Each channel scored at its own plane, one the image does not hold never read, and the
		# planes set before the slice is picked, never after
		grep -qF 'if (channelPosition[sfCh] < 1) continue;' "$TMP/fn/z$lab/SharpestInFrame" && grep -qF 'sfPos = ActualChannel(sfCh + 1);' "$TMP/fn/z$lab/SharpestInFrame" \
			&& grep -qF 'Stack.setPosition(sfPos, sfZi, sfTi);' "$TMP/fn/z$lab/SharpestInFrame" \
			|| { echo "$lab: SharpestInFrame does not score each channel at its own plane, or reads one the image does not hold" | indent; bad=1; }
		v=$(awk '/rename\("Original Image"\);/ { r = NR } /SlicePlane\(i\);/ { if (!p) p = NR } /SetChannelPositions\(\);/ { s[++n] = NR } END { ok = 0; for (k = 1; k <= n; k++) { if (r && p && s[k] > r && s[k] < p) ok = 1; if (p && s[k] > p) { ok = 0; break } } print (ok ? "ok" : "no") }' "$TMP/fn/z$lab/OpenIndex")
		[ "$v" = ok ] || { echo "$lab: OpenIndex does not set each channel's plane before the slice is picked" | indent; bad=1; }
		ops=$(grep -oE 'run\("[^"]+"|getRawStatistics\(' "$TMP/fn/z$lab/SharpestInFrame" | tr '\n' ' ')
		echo "$lab: the slice score: $ops" | indent
		[ -f "$TMP/fn/z$lab/$w" ] || continue
		# Each MoveChannel( line: "in" when a block open around it is the loop
		# over the slices, by brace depth (strings and comments taken out first)
		v=$(awk '
			function inz(   k) { for (k = 1; k <= d; k++) if (st[k] ~ /for \(.*<= (pb|so)Z;/) return 1; return 0 }
			{ s = $0; gsub(/"[^"]*"/, "", s); sub(/\/\/.*/, "", s); was = inz() }
			{ n = length(s); for (q = 1; q <= n; q++) { ch = substr(s, q, 1); if (ch == "{") st[++d] = $0; else if (ch == "}" && d > 0) d-- } }
			/MoveChannel\(/ { print ((was || inz()) ? "in" : "out") }' "$TMP/fn/z$lab/$w")
		[ -n "$v" ] || { echo "$lab: $w does not call MoveChannel" | indent; bad=1; }
		printf '%s\n' "$v" | grep -qx out && { echo "$lab: $w moves a channel outside a loop over the slices" | indent; bad=1; }
	done
	if [ $QUICK = 0 ]; then
		find_java
		if [ "$JAVA_STATE" = ok ]; then
			mkdir -p "$TMP/zst"
			out=$(timeout 300 "$JRE" -Xmx1g -cp "$NCP$CPSEP$IJJAR" org.openjdk.nashorn.tools.Shell "Checks/z stack check.js" -- "$(pwd -W 2>/dev/null || pwd)/" "$(cygpath -m "$TMP/zst" 2>/dev/null || echo "$TMP/zst")/" 2>&1)
			last=$(printf '%s\n' "$out" | grep -E '^(PASS|FAIL) ' | tail -1)
			printf '%s\n' "$out" | grep -E '^  FAIL |rror' | head -n 10 | indent
			echo "${last:-no result line}" | cut -c1-110 | indent
			case "$last" in PASS*) ;; *) bad=1 ;; esac
		else
			echo "the functions not run: $JAVA_STATE" | indent
		fi
	fi
	[ $bad = 0 ] && pass "z stacks cut to their sharpest slice before measuring, FluoroMAP's slice score, every slice moved$([ $QUICK = 0 ] && echo ', and the functions run on made stacks')" \
	             || fail "the z stack path is not whole (above)"
}

# Guards time series. In the text, both
# programs: a series' functions are there. OpenIndex cuts a series to its
# frame 1 (FramePlane) after it opens it, so the measurement is only ever
# handed a plane, and FramePlane cuts one frame, never more (of a z stack
# over time one slice of it). The drift is the
# reference channel's frames matched to its frame 1, never chained. Each
# frame's channels are matched to the reference channel of that same frame,
# one match per plane. Align to integer is the drift's sub-pixel shift
# rounded plus the channel's whole answer. Single image matches the frames
# after the kinds are chosen and before the result screen, Many images in
# pass B before the moves. Frame drift.csv says "Not corrected" for a drift
# with no clear frame, its clear frames counted once per series. The
# write path moves every plane, MoveChannel
# inside the loops over the frames and over the slices. Then, without
# --quick, Checks/time series check.js runs the functions themselves on a
# series it makes, through the correlation compiled in the helpers jar of the
# Fiji the checks run in: the refusals and words, the frame cut, the
# corrections, the drift and each frame's channels to the pixel, the clear rule and
# the nearest clear frame, the drift not corrected, the matches kept, the moves, the crop,
# Frame drift.csv and the record's lines
SERIES_FNS="AllocateSeries SeriesWords FrameIntervalSeconds FramePlane SetCorrections ScriptedCorrections SeriesAllocate SeriesTile SeriesReferenceWhy DriftSeries DriftChannel MatchHow MatchFill SeriesChannels DriftProgress DriftPack DriftPackFrames DriftUnpack SeriesApplied SeriesMoves PlaneMove SeriesExtent SeriesCropRefusal SeriesColumns WriteFrameDrift MatchWhyWords DriftSourceWords MatchSourceWords MatchClearCount MatchTakenList DriftEdgeCount DriftLargest DriftLargestWords SeriesHowWords SeriesMeasuredWords SeriesLines"
check_series() {
	local f lab fn bad=0 w first v out last hj gj fj
	for f in "${PROGRAMS[@]}"; do
		if [ "$f" = "$MANY" ]; then lab=many; w=PassB; else lab=single; w=SaveOutputs; fi
		split_functions "$f" "$TMP/fn/t$lab"
		for fn in $SERIES_FNS; do
			[ -f "$TMP/fn/t$lab/$fn" ] || { echo "$lab: no function $fn" | indent; bad=1; }
		done
		[ -f "$TMP/fn/t$lab/FramePlane" ] || continue
		first=$(grep -n 'OpenSeries(' "$TMP/fn/t$lab/OpenIndex" | head -n 1 | cut -d: -f1)
		v=$(grep -n 'FramePlane(' "$TMP/fn/t$lab/OpenIndex" | head -n 1 | cut -d: -f1)
		if [ -z "$v" ] || [ -z "$first" ] || [ "$v" -le "$first" ]; then echo "$lab: OpenIndex does not cut a series to its frame 1 after opening it" | indent; bad=1; fi
		grep -q 'duplicate frames=1' "$TMP/fn/t$lab/FramePlane" || { echo "$lab: FramePlane does not cut frame 1" | indent; bad=1; }
		grep -qE 'channels=|Z Project' "$TMP/fn/t$lab/FramePlane" && { echo "$lab: FramePlane takes more than one frame" | indent; bad=1; }
		grep -oE 'frames=[^ "]*' "$TMP/fn/t$lab/FramePlane" | grep -qvx 'frames=1' && { echo "$lab: FramePlane takes a frame other than frame 1" | indent; bad=1; }
		v=$(grep -c 'MeasureOffset(' "$TMP/fn/t$lab/DriftChannel")
		first=$(grep -c 'MeasureOffset("_df_ref", "_df_mov")' "$TMP/fn/t$lab/DriftChannel")
		if [ "$v" != 1 ] || [ "$first" != 1 ]; then echo "$lab: the drift matches a frame to something other than its frame 1" | indent; bad=1; fi
		v=$(grep -c 'DriftChannel(' "$TMP/fn/t$lab/DriftSeries")
		first=$(grep -c 'DriftChannel(ReferenceChannel - 1,' "$TMP/fn/t$lab/DriftSeries")
		if [ "$v" != 1 ] || [ "$first" != 1 ]; then echo "$lab: the drift is measured on a channel other than the reference" | indent; bad=1; fi
		v=$(grep -c 'MeasureOffset(' "$TMP/fn/t$lab/SeriesChannels")
		first=$(grep -c 'MeasureOffset("_fc_ref", "_fc_mov")' "$TMP/fn/t$lab/SeriesChannels")
		if [ "$v" != 1 ] || [ "$first" != 1 ]; then echo "$lab: a frame's channel is matched to something other than the reference channel" | indent; bad=1; fi
		v=$(grep -c 'Stack.setPosition(' "$TMP/fn/t$lab/SeriesChannels")
		first=$(grep -cE 'Stack.setPosition\((scRefPos|scPos), scAt, scTi\);' "$TMP/fn/t$lab/SeriesChannels")
		if [ "$v" != 2 ] || [ "$first" != 2 ]; then echo "$lab: a channel is matched to the reference channel of another frame" | indent; bad=1; fi
		# Each channel at its own plane, one the image does not hold never read
		grep -qF 'scRefPos = ActualChannel(scRef + 1);' "$TMP/fn/t$lab/SeriesChannels" && grep -qF 'scPos = ActualChannel(sc + 1);' "$TMP/fn/t$lab/SeriesChannels" \
			&& grep -qF 'if (channelPosition[sc] < 1) continue;' "$TMP/fn/t$lab/SeriesChannels" && grep -qF 'if (scRefHeld == 0) continue;' "$TMP/fn/t$lab/SeriesChannels" \
			|| { echo "$lab: SeriesChannels does not read each channel at its own plane, or reads one the image does not hold" | indent; bad=1; }
		# Each plane's move is PlaneMove's, which the result screen's crop works from too
		grep -q 'PlaneX = WholeOf(pmDsx) + pmCx;' "$TMP/fn/t$lab/PlaneMove" && grep -q 'PlaneY = WholeOf(pmDsy) + pmCy;' "$TMP/fn/t$lab/PlaneMove" \
			|| { echo "$lab: Align to integer is not the drift's sub-pixel shift rounded plus the channel's whole answer" | indent; bad=1; }
		grep -q 'PlaneMove(smIdx, smC, smTi, smOn);' "$TMP/fn/t$lab/SeriesMoves" && grep -q 'PlaneMove(ceIdx, ceC, ceTi, ceOn);' "$TMP/fn/t$lab/SeriesExtent" \
			|| { echo "$lab: the moves and the result screen's crop are not both PlaneMove's" | indent; bad=1; }
		grep -q 'if (dsClear == 0) return "Not corrected";' "$TMP/fn/t$lab/DriftSourceWords" \
			&& grep -q 'wfDriftClear = MatchClearCount(DriftHow, 1, DriftT - 1);' "$TMP/fn/t$lab/WriteFrameDrift" \
			&& grep -q 'DriftSourceWords(wfTi, wfDriftClear)' "$TMP/fn/t$lab/WriteFrameDrift" \
			|| { echo "$lab: Frame drift.csv does not say Not corrected for a drift with no clear frame" | indent; bad=1; }
		if [ "$lab" = single ]; then
			v=$(awk '/ChooseKinds\(\);/ { k = NR } /MatchFrames\(\);/ { m = NR } /ResultScreen\(\);/ { r = NR } END { print ((k && m && r && k < m && m < r) ? "ok" : "no") }' "$TMP/fn/t$lab/SingleMain")
			[ "$v" = ok ] || { echo "single: the frames are not matched after the kinds are chosen and before the result screen" | indent; bad=1; }
			grep -q 'SeriesChannels(0, "_TSeries", ' "$TMP/fn/t$lab/MatchFrames" || { echo "single: MatchFrames does not match each frame's channels" | indent; bad=1; }
		else
			v=$(awk '/DriftSeries\(pb,/ { d = NR } /SeriesChannels\(pb,/ { c = NR } /SeriesMoves\(pb\);/ { m = NR } END { print ((d && c && m && d < c && c < m) ? "ok" : "no") }' "$TMP/fn/t$lab/PassB")
			[ "$v" = ok ] || { echo "many: pass B does not match the drift and each frame's channels before the moves" | indent; bad=1; }
		fi
		[ -f "$TMP/fn/t$lab/$w" ] || continue
		# Each MoveChannel( line: "in" when blocks open around it are the loops
		# over the frames and over the slices, by brace depth (strings and
		# comments taken out first)
		v=$(awk '
			function inl(re,   k) { for (k = 1; k <= d; k++) if (st[k] ~ re) return 1; return 0 }
			function both() { return inl("for [(].*<= (pb|so)T;") && inl("for [(].*<= (pb|so)Z;") }
			{ s = $0; gsub(/"[^"]*"/, "", s); sub(/\/\/.*/, "", s); was = both() }
			{ n = length(s); for (q = 1; q <= n; q++) { ch = substr(s, q, 1); if (ch == "{") st[++d] = $0; else if (ch == "}" && d > 0) d-- } }
			/MoveChannel\(/ { print ((was || both()) ? "in" : "out") }' "$TMP/fn/t$lab/$w")
		[ -n "$v" ] || { echo "$lab: $w does not call MoveChannel" | indent; bad=1; }
		printf '%s\n' "$v" | grep -qx out && { echo "$lab: $w moves a channel outside the loops over the frames and the slices" | indent; bad=1; }
	done
	if [ $QUICK = 0 ]; then
		find_java
		hj="$FIJI_DIR/plugins/SHOC image alignment/Channel-Alignment-helpers.jar"
		command -v cygpath >/dev/null && hj=$(cygpath -u "$hj")
		gj=$(ls "$(dirname "$(dirname "$(dirname "$hj")")")"/jars/groovy-[0-9]*.jar 2>/dev/null | head -1)
		fj=$(ls "$(dirname "$(dirname "$(dirname "$hj")")")"/jars/jtransforms-*.jar 2>/dev/null | head -1)
		if [ "$JAVA_STATE" = ok ] && [ -f "$hj" ] && [ -n "$gj" ] && [ -n "$fj" ]; then
			mkdir -p "$TMP/tst"
			out=$(timeout 300 "$JRE" -Xmx1g -cp "$NCP$CPSEP$IJJAR$CPSEP$(cygpath -m "$hj" 2>/dev/null || echo "$hj")$CPSEP$(cygpath -m "$gj" 2>/dev/null || echo "$gj")$CPSEP$(cygpath -m "$fj" 2>/dev/null || echo "$fj")" org.openjdk.nashorn.tools.Shell "Checks/time series check.js" -- "$(pwd -W 2>/dev/null || pwd)/" "$(cygpath -m "$TMP/tst" 2>/dev/null || echo "$TMP/tst")/" 2>&1)
			last=$(printf '%s\n' "$out" | grep -E '^(PASS|FAIL) ' | tail -1)
			printf '%s\n' "$out" | grep -E '^  FAIL |^    |rror' | head -n 12 | indent
			echo "${last:-no result line}" | cut -c1-110 | indent
			case "$last" in PASS*) ;; *) bad=1 ;; esac
		elif [ "$JAVA_STATE" != ok ]; then
			echo "the functions not run: $JAVA_STATE" | indent
		else
			echo "the functions not run: no helpers jar, Groovy jar or JTransforms jar in $FIJI_DIR" | indent
		fi
	fi
	[ $bad = 0 ] && pass "series cut to frame 1 before measuring, the drift to the reference's frame 1, each frame's channels to that frame's reference, every plane moved$([ $QUICK = 0 ] && echo ', and the functions run on a made series')" \
	             || fail "the time series path is not whole (above)"
}

# Guards z stacks over time. In the text, both programs: their
# functions are there, no kind is refused for being both, and every kind
# aligned. OpenIndex picks the slice before it cuts the frame (SlicePlane, then
# FramePlane): SlicePlane leaves a z stack over time whole, and FramePlane cuts
# frame 1's sharpest slice, so the measurement is handed that plane. The pick
# is a z stack's rule on one frame (SharpestInFrame), SharpestSlice's on frame 1.
# Each frame is matched on its own sharpest slice: DriftSeries and
# SeriesChannels set up the series' slices (SeriesSlices) before they match,
# FrameSlice takes frame 1's measured slice and every other frame's own pick,
# and DriftChannel and SeriesChannels cut every plane at FrameSlice of its
# frame. Frame drift.csv's last column is the slice measured. A z stack over
# time as the representative image makes the run's kind 3. The write path's
# loops over the frames and the slices are the series check's. Then, without
# --quick, Checks/zt check.js runs the functions themselves on z stacks over
# time it makes: the kinds and words, the plane cut, each frame's pick
# following content that drifts along z by known slices, the drift and each
# frame's channels to the pixel on those picks, the same on the whole image
# measured by Per-image offset's path and by pass B's, Frame drift.csv's
# slice column, the memory and the record
ZT_FNS="KindRefusal SeriesNoun StackSeriesWords SeriesSlices FrameSlice FrameSliceCell FrameRangeWords SlicePlane FramePlane SharpestSlice SharpestInFrame DriftSeries DriftChannel SeriesChannels ImageNeedBytes SliceMeasuredWords"
check_zt() {
	local f lab fn bad=0 v first out last hj gj fj
	for f in "${PROGRAMS[@]}"; do
		if [ "$f" = "$MANY" ]; then lab=many; else lab=single; fi
		split_functions "$f" "$TMP/fn/zt$lab"
		for fn in $ZT_FNS; do
			[ -f "$TMP/fn/zt$lab/$fn" ] || { echo "$lab: no function $fn" | indent; bad=1; }
		done
		if [ "$lab" = many ]; then
			for fn in StackRecordMany SeriesRecordMany; do [ -f "$TMP/fn/zt$lab/$fn" ] || { echo "many: no function $fn" | indent; bad=1; }; done
			grep -q 'KindWanted = 3;' "$TMP/fn/zt$lab/ReadRepresentative" || { echo "many: a z stack over time does not make the run's kind 3" | indent; bad=1; }
		else
			for fn in StackRecordOne SeriesRecordOne; do [ -f "$TMP/fn/zt$lab/$fn" ] || { echo "single: no function $fn" | indent; bad=1; }; done
		fi
		grep -qE '(ZtWords|ZtStopWords)\(' "$f" && { echo "$lab: the z + t refusal is still there" | indent; bad=1; }
		grep -qE 'which this version does not align|This version aligns flat images' "$f" && { echo "$lab: words that refuse a z stack over time are still there" | indent; bad=1; }
		grep -q 'KindWanted == 3' "$TMP/fn/zt$lab/KindRefusal" || { echo "$lab: KindRefusal has no run of z stacks over time" | indent; bad=1; }
		[ -f "$TMP/fn/zt$lab/OpenIndex" ] || { echo "$lab: no function OpenIndex" | indent; bad=1; continue; }
		first=$(grep -n 'SlicePlane(' "$TMP/fn/zt$lab/OpenIndex" | head -n 1 | cut -d: -f1)
		v=$(grep -n 'FramePlane(' "$TMP/fn/zt$lab/OpenIndex" | head -n 1 | cut -d: -f1)
		if [ -z "$v" ] || [ -z "$first" ] || [ "$first" -ge "$v" ]; then echo "$lab: OpenIndex does not cut the slice before the frame" | indent; bad=1; fi
		[ -f "$TMP/fn/zt$lab/SharpestInFrame" ] && {
			v=$(grep -c 'Stack.setPosition(' "$TMP/fn/zt$lab/SharpestInFrame")
			first=$(grep -cE 'Stack.setPosition\([^)]*, sfTi\);' "$TMP/fn/zt$lab/SharpestInFrame")
			if [ "$v" = 0 ] || [ "$v" != "$first" ]; then echo "$lab: SharpestInFrame reads a frame other than the one it scores" | indent; bad=1; fi
		}
		grep -q 'if (spT > 1) return;' "$TMP/fn/zt$lab/SlicePlane" || { echo "$lab: SlicePlane cuts a z stack over time" | indent; bad=1; }
		grep -q 'fpAt = SharpestSlice(fpIdx);' "$TMP/fn/zt$lab/FramePlane" && grep -q 'duplicate slices=" + d2s(fpAt, 0) + " frames=1"' "$TMP/fn/zt$lab/FramePlane" \
			|| { echo "$lab: FramePlane does not cut frame 1's sharpest slice" | indent; bad=1; }
		[ -f "$TMP/fn/zt$lab/FrameSlice" ] && {
			grep -q 'fsAt = SharpestSlice(FrameSliceIdx);' "$TMP/fn/zt$lab/FrameSlice" && grep -q 'fsAt = SharpestInFrame(FrameSliceIdx, fsTi, FrameSliceSet);' "$TMP/fn/zt$lab/FrameSlice" \
				|| { echo "$lab: a frame's slice is not a z stack's pick on that frame, frame 1's the one it was measured on" | indent; bad=1; }
		}
		[ -f "$TMP/fn/zt$lab/DriftSeries" ] && {
			v=$(awk '/SeriesSlices\(dsIdx, dsTitle\);/ { h = NR } /DriftChannel\(/ { d = NR } END { print ((h && d && h < d) ? "ok" : "no") }' "$TMP/fn/zt$lab/DriftSeries")
			[ "$v" = ok ] || { echo "$lab: the drift is not matched on each frame's own slice" | indent; bad=1; }
		}
		[ -f "$TMP/fn/zt$lab/SeriesChannels" ] && {
			v=$(awk '/SeriesSlices\(scIdx, scTitle\);/ { if (!h) h = NR } /scAt = FrameSlice\(scTi\);/ { if (!f) f = NR } /Stack.setPosition\(/ { if (!p) p = NR } END { print ((h && f && p && h < f && f < p) ? "ok" : "no") }' "$TMP/fn/zt$lab/SeriesChannels")
			[ "$v" = ok ] || { echo "$lab: each frame's channels are not matched on that frame's own slice" | indent; bad=1; }
		}
		[ -f "$TMP/fn/zt$lab/DriftChannel" ] && {
			v=$(grep -c 'Stack.setPosition(' "$TMP/fn/zt$lab/DriftChannel")
			first=$(grep -cE 'Stack.setPosition\(dcPos, dcAt, (1|dcTi)\);' "$TMP/fn/zt$lab/DriftChannel")
			grep -q 'dcAt = FrameSlice(1);' "$TMP/fn/zt$lab/DriftChannel" && grep -q 'dcAt = FrameSlice(dcTi);' "$TMP/fn/zt$lab/DriftChannel" || first=0
			# The channel at its own plane, never read when the image does not hold it
			grep -qF 'dcPos = ActualChannel(dcC + 1);' "$TMP/fn/zt$lab/DriftChannel" && grep -qF 'if (channelPosition[dcC] < 1) return 0;' "$TMP/fn/zt$lab/DriftChannel" || first=0
			if [ "$v" != 2 ] || [ "$first" != 2 ]; then echo "$lab: the drift's planes are not cut at each frame's own slice" | indent; bad=1; fi
		}
		grep -q 'FRAME_DRIFT_HEADER = ".*,Shift_Y_px,Slice_Measured";' "$f" && grep -q '+ "," + FrameSliceCell(wfIdx, wfTi);$' "$TMP/fn/zt$lab/WriteFrameDrift" \
			|| { echo "$lab: Frame drift.csv's last column is not the slice measured" | indent; bad=1; }
	done
	if [ $QUICK = 0 ]; then
		find_java
		hj="$FIJI_DIR/plugins/SHOC image alignment/Channel-Alignment-helpers.jar"
		command -v cygpath >/dev/null && hj=$(cygpath -u "$hj")
		gj=$(ls "$(dirname "$(dirname "$(dirname "$hj")")")"/jars/groovy-[0-9]*.jar 2>/dev/null | head -1)
		fj=$(ls "$(dirname "$(dirname "$(dirname "$hj")")")"/jars/jtransforms-*.jar 2>/dev/null | head -1)
		if [ "$JAVA_STATE" = ok ] && [ -f "$hj" ] && [ -n "$gj" ] && [ -n "$fj" ]; then
			mkdir -p "$TMP/ztc"
			out=$(timeout 300 "$JRE" -Xmx1g -cp "$NCP$CPSEP$IJJAR$CPSEP$(cygpath -m "$hj" 2>/dev/null || echo "$hj")$CPSEP$(cygpath -m "$gj" 2>/dev/null || echo "$gj")$CPSEP$(cygpath -m "$fj" 2>/dev/null || echo "$fj")" org.openjdk.nashorn.tools.Shell "Checks/zt check.js" -- "$(pwd -W 2>/dev/null || pwd)/" "$(cygpath -m "$TMP/ztc" 2>/dev/null || echo "$TMP/ztc")/" 2>&1)
			last=$(printf '%s\n' "$out" | grep -E '^(PASS|FAIL) ' | tail -1)
			printf '%s\n' "$out" | grep -E '^  FAIL |^    |rror' | head -n 12 | indent
			echo "${last:-no result line}" | cut -c1-110 | indent
			case "$last" in PASS*) ;; *) bad=1 ;; esac
		elif [ "$JAVA_STATE" != ok ]; then
			echo "the functions not run: $JAVA_STATE" | indent
		else
			echo "the functions not run: no helpers jar, Groovy jar or JTransforms jar in $FIJI_DIR" | indent
		fi
	fi
	[ $bad = 0 ] && pass "z stacks over time taken, each frame matched on its own sharpest slice, frame 1's the reference plane, the slice in Frame drift.csv$([ $QUICK = 0 ] && echo ', and the functions run on made z stacks over time')" \
	             || fail "the z stack over time path is not whole (above)"
}

#----------------------------------------------------------------------------
# WHAT A SERIES SAYS OF ITSELF. A series says on screen and in
# its files how much of it was measured, and these hold:
# the result screen's crop is the crop written, Channel sampling.csv covers
# every channel resampled in any frame, the Keep drift line, the Calculate
# offset summary's sub-pixel offset, an OME-TIFF's copy named without ".ome",
# the log's line for a series, and the three small mismatches. The
# series whose drift is not corrected counted apart, frame 1 keeping its own
# answer not counted as taken, the drift's largest step and total as
# corrected, Calculate's result screen caption. What these
# functions give is run in Checks/time series check.js and Checks/z stack
# check.js (series, zstacks). This check holds each line where it is called
# from, one per row: program (both, single, many or js), function, the line's
# text, and what is lost without it
SERIES_HOOKS=$(cat <<'EOF'
both~WriteFrameDrift~SeriesTally(wfIdx, wfName);~a series written is not counted for the summary, the record and the end message
both~ShowOffsets~PlotShareWarn = SeriesShareWarn();~the plot is not warned of a series that took another frame's answer on most frames
both~PlotSpec~psWarn = PlotShareWarn + psWarn;~the plot's warn leaves out a series that took another frame's answer on most frames
both~PlotSpec~psNote = "Shifts on frame 1. Every frame's are saved in " + FRAME_DRIFT_FILE;~the plot's note does not say a series' channel shifts are frame 1's, every frame's in Frame drift.csv
both~WriteSummary~wsmOut = wsmOut + TallyDriftWords() + "\n";~the summary has no line for a series' drift
both~WriteSummary~"the reference, moved by the drift, " + wsmRange;~the summary does not say the drift moved the reference
both~WriteSummary~". Saved as x " + Fixed(SumSx[wsm], 3) + ", y " + Fixed(SumSy[wsm], 3) + " px, x "~the Calculate offset summary does not give the sub-pixel offset saved
both~SeriesHowWords~"  Each plane moved once, by its channel's move in that frame\n"~the record's Keep drift line says the drift moved the planes
both~SamplingVerdict~if (SeriesMoveX[sv * DriftT + svTi] != 0 || SeriesMoveY[sv * DriftT + svTi] != 0) svIs = 1;~Channel sampling.csv leaves out a channel resampled in a later frame only
both~StackColumns~if (RecUsable[scIdx] != 1) scB = "";~Slice_Measured is not blank for an image not assessed
single~ChooseImage~SrcBase = OutputBase(SrcName, File.getDirectory(SrcPath));~the aligned copy of an OME-TIFF keeps ".ome" in its name
many~AlignedName~anBase = OutputBase(File.getName(PathList[anIdx]), File.getDirectory(PathList[anIdx]));~an aligned copy of an OME-TIFF keeps ".ome" in its name
single~ResultScreen~rsField = FieldLayers(rsRows, rsDx, rsDy, FieldCrop(rsRows, rsDx, rsDy, rsSubX, rsSubY));~the result screen's crop is not the crop written
single~WriteRecordOne~"Every measurement of frame 1: " + LOG_FILE~the record says the log holds every measurement of a series
many~WriteRecord~", every measurement of frame 1 in " + LOG_FILE~the record says the log holds every measurement of a series
many~WriteRecord~"  Chosen by the operator, neither kind recommended\n"~the record's line on a channel with no recommendation reads against the shifts CSV's Recommended
many~WriteRecord~if (wrNamed > 0) wrOut = wrOut + "\nChannel names were compared~the channel names line is written when no image states names
single~EndWindow~if (TallyWarnWords != "") ewNotes = ewNotes + "\n" + TallyWarnWords;~the end message does not warn of a series that took another frame's answer on most frames
many~EndWindow~if (TallyWarnN > 0) ewNotes = ewNotes + "\n" + d2s(TallyWarnN, 0)~the end message does not count the series that took another frame's answer on most frames
many~SeriesEachMany~" + d2s(TallyWarnN, 0) + " of " + d2s(TallySeries, 0) + ", " + TallyWarnNames + seMore~the record does not name the series that took another frame's answer on most frames
js~~var crop = saved ? this.cropOf(spec, cx, cy)~the result screen's picture as saved is not cropped as the image is written
js~~if (fk == 1) fl.push(this.cropWords(fp.crop));~the line under the result screen's picture as saved is not the crop written
both~SeriesTally~if (SeriesTookMost(tyIdx) == 1) {~a series whose drift is not corrected is counted as one that took another frame's answer
both~SeriesTally~TallyNoneNames = TallyNoneNames + tyName;~the series whose drift is not corrected are not named
both~SeriesTally~TallyChanTaken[tyC] = TallyChanTaken[tyC] + MatchTakenCount(ChanHow, ChanFrom, tyD, DriftT);~the summary counts frame 1 keeping its own answer as taken
both~SeriesMeasuredWords~smTaken = MatchTakenCount(ChanHow, ChanFrom, smC * DriftT, DriftT);~the result screen counts frame 1 keeping its own answer as taken
both~SeriesLines~MatchTakenList(ChanHow, ChanFrom, sl * DriftT, DriftT)~the record's list of frames taken counts frame 1 keeping its own answer
both~DriftLargestWords~if (dwTook == 1) dwOut = dwOut + ". Frame "~the record's largest step does not say it lies beside a frame that took another frame's answer
both~TallyDriftWords~tdAs = ". As corrected, each frame at the answer it took, its largest total ";~the summary's largest total and step do not say they are of the drift as corrected
both~WriteSummary~wsmBy = ", the drift and its match in each frame added";~the summary says a channel moved by its own match in frames that took another frame's
single~FieldLayers~if (OffsetKind == "calculate") flSaved = "Moved as marked";~Calculate offset's result screen says its picture is as it will be saved
many~SeriesEachMany~"Series whose drift was clear on no frame after frame 1, so it is not corrected: "~the record does not count and name apart the series whose drift is not corrected
many~SeriesEachMany~if (seHead != "") seOut = "\n" + seHead;~the record's counts of series do not come before its heading and list
many~EndWindow~if (TallyDriftNone > 0) ewNotes = ewNotes + "\nIn "~the end message does not count apart the series whose drift is not corrected
EOF
)

# Guards the channel positions: channelPosition holds the open image's,
# so each function that opens an image by OpenSeries and then reads it by
# channel, itself or through the functions it calls, sets them right after it
# names the image. The first line after the rename that follows the open,
# comments aside, is SetChannelPositions(), and nothing before it reads by
# channel. The readers are found from the text: each function that reads
# channelPosition[...] (SetChannelPositions aside, which writes it), and each
# that calls one, up to the top. A function that opens an image and reads no
# channel must be one of OPEN_SHAPE_ONLY, the two that open it for its
# header's shape and size, after which every channel is read through OpenIndex
# or on the image opened again in pass B or SaveOutputs
OPEN_SHAPE_ONLY="ReadImage ReadRepresentative"
positions_read() {
	awk '
		function clean(s) { gsub(/"([^"\\]|\\.)*"/, "\"\"", s); sub(/\/\/.*/, "", s); return s }
		function calls(s, out,   g, n) {
			n = 0
			while (match(s, /[A-Za-z_][A-Za-z0-9_]*[ \t]*\(/)) {
				g = substr(s, RSTART, RLENGTH); sub(/[ \t]*\($/, "", g)
				if (RSTART == 1 || substr(s, RSTART - 1, 1) != ".") out[++n] = g
				s = substr(s, RSTART + RLENGTH)
			}
			return n
		}
		/^function [A-Za-z_][A-Za-z0-9_]*\(/ && cur == "" {
			cur = $0; sub(/^function /, "", cur); sub(/\(.*/, "", cur)
			if (cur in defd) { cur = ""; next }
			defd[cur] = 1; nl[cur] = 0; next
		}
		cur != "" { L[cur, ++nl[cur]] = $0; if ($0 ~ /^}/) cur = "" }
		END {
			for (fn in defd) for (k = 1; k <= nl[fn]; k++) {
				s = clean(L[fn, k])
				if (fn != "SetChannelPositions" && s ~ /channelPosition\[/) rd[fn] = 1
				m = calls(s, c); for (j = 1; j <= m; j++) if (c[j] in defd) call[fn, c[j]] = 1
			}
			do {
				ch = 0
				for (fn in defd) if (!(fn in rd)) for (g in rd) if ((fn, g) in call) { rd[fn] = 1; ch = 1; break }
			} while (ch)
			for (fn in defd) {
				if (fn == "OpenSeries") continue
				o = 0
				for (k = 1; k <= nl[fn]; k++) if (clean(L[fn, k]) ~ /(^|[^A-Za-z0-9_.])OpenSeries[ \t]*\(/) { o = k; break }
				if (!o) continue
				if (!(fn in rd)) { print "free " fn; continue }
				r = 0
				for (k = o + 1; k <= nl[fn]; k++) if (clean(L[fn, k]) ~ /(^|[^A-Za-z0-9_.])rename[ \t]*\(/) { r = k; break }
				n = 0
				if (r) for (k = r + 1; k <= nl[fn]; k++) { t = L[fn, k]; if (t ~ /^[ \t]*$/ || t ~ /^[ \t]*\/\//) continue; n = k; break }
				early = ""
				for (k = o; k < (n ? n : nl[fn] + 1); k++) { m = calls(clean(L[fn, k]), c); for (j = 1; j <= m; j++) if ((c[j] in rd) && early == "") early = c[j] }
				if (!r) print "bad " fn " names no image after its open"
				else if (early != "") print "bad " fn " reads by channel (" early ") before it sets the positions"
				else if (!n || L[fn, n] !~ /^[ \t]*SetChannelPositions\(\);[ \t]*$/) print "bad " fn " does not set the positions right after its rename"
				else print "set " fn
			}
		}' "$1" | sort
}
check_channel_positions() {
	local f lab out bad=0 want w line
	for f in "${PROGRAMS[@]}"; do
		if [ "$f" = "$MANY" ]; then lab=many; want="OpenIndex PassB"; else lab=single; want="OpenIndex SaveOutputs"; fi
		out=$(positions_read "$f")
		while IFS= read -r line; do
			case "$line" in
				"") ;;
				"set "*) ;;
				"free "*) inlist "${line#free }" "$OPEN_SHAPE_ONLY" || { echo "$lab: ${line#free } opens an image and reads no channel: set the positions after its rename, or name it in OPEN_SHAPE_ONLY once its callers' reads are checked" | indent; bad=1; } ;;
				*) echo "$lab: ${line#bad }" | indent; bad=1 ;;
			esac
		done <<< "$out"
		for w in $want; do printf '%s\n' "$out" | grep -qx "set $w" || { echo "$lab: $w does not set the positions on the image it opens" | indent; bad=1; }; done
		echo "$lab: set after the open in $(printf '%s\n' "$out" | sed -n 's/^set //p' | tr '\n' ' ')and none read in $(printf '%s\n' "$out" | sed -n 's/^free //p' | tr '\n' ' ')" | indent
	done
	[ $bad = 0 ] && pass "every image opened and read by channel has its own channel positions, set right after it is named" \
	             || fail "an image is read by channel with positions not its own (above)"
}

# BOTH KINDS CLEAR, IN DIFFERENT PLACES. In the text, both
# programs: KindsApart and KindsApartSlot are there, and SeriesChannels makes a
# clear frame MATCH_KINDS under the rule, on frame 1 and on every other frame,
# with either kind chosen.
# Align single image.ijm's result screen pre-sets such a field to Do not align,
# and Align many images.ijm's folder (KindsFolder) is called by ReviewMeasure
# before the review's median. Then, without --quick, Checks/kinds check.js
# runs the functions on measurements it sets: the rule's edges, the folder's
# keep and list, no folder under 3 clear answers, the recommendation and the
# words
KINDS_FNS="KindsApart KindsApartSlot SeriesChannels MatchWhyWords"
check_kinds() {
	local f lab fn bad=0 v out last
	for f in "${PROGRAMS[@]}"; do
		if [ "$f" = "$MANY" ]; then lab=many; else lab=single; fi
		split_functions "$f" "$TMP/fn/k$lab"
		for fn in $KINDS_FNS; do
			[ -f "$TMP/fn/k$lab/$fn" ] || { echo "$lab: no function $fn" | indent; bad=1; }
		done
		[ -f "$TMP/fn/k$lab/SeriesChannels" ] || continue
		v=$(grep -c '= MATCH_KINDS;' "$TMP/fn/k$lab/SeriesChannels")
		[ "$v" = 4 ] && [ "$(grep -c "KindsApart(offsetAtEdge, offsetMargin, offsetX, offsetY, gapAtEdge, gapMargin, gapX, gapY) == 1" "$TMP/fn/k$lab/SeriesChannels")" = 2 ] || { echo "$lab: SeriesChannels does not put frame 1 and the other frames under the rule, each kind" | indent; bad=1; }
		grep -q 'KindsApartSlot(scSlot) == 1' "$TMP/fn/k$lab/SeriesChannels" || { echo "$lab: SeriesChannels' frame 1 is not under the rule" | indent; bad=1; }
		grep -q 'mwHow == MATCH_KINDS' "$TMP/fn/k$lab/MatchWhyWords" || { echo "$lab: MatchWhyWords has no words for the rule" | indent; bad=1; }
	done
	grep -q 'KindsApartSlot(rsSlot) == 1) rsMarks\[rs\] = 2;' "$TMP/fn/ksingle/ResultScreen" 2>/dev/null || { echo "single: ResultScreen does not pre-set a field under the rule to Do not align" | indent; bad=1; }
	[ -f "$TMP/fn/kmany/KindsFolder" ] || { echo "many: no function KindsFolder" | indent; bad=1; }
	v=$(grep -n 'KindsFolder();' "$TMP/fn/kmany/ReviewMeasure" 2>/dev/null | head -n 1 | cut -d: -f1)
	last=$(grep -n 'ReviewHasMedian = ' "$TMP/fn/kmany/ReviewMeasure" 2>/dev/null | head -n 1 | cut -d: -f1)
	if [ -z "$v" ] || [ -z "$last" ] || [ "$v" -ge "$last" ]; then echo "many: ReviewMeasure does not settle the fields under the rule before the review's median" | indent; bad=1; fi
	if [ $QUICK = 0 ]; then
		find_java
		if [ "$JAVA_STATE" = ok ]; then
			mkdir -p "$TMP/kc"
			out=$(timeout 300 "$JRE" -Xmx1g -cp "$NCP$CPSEP$IJJAR" org.openjdk.nashorn.tools.Shell "Checks/kinds check.js" -- "$(pwd -W 2>/dev/null || pwd)/" "$(cygpath -m "$TMP/kc" 2>/dev/null || echo "$TMP/kc")/" 2>&1)
			last=$(printf '%s\n' "$out" | grep -E '^(PASS|FAIL) ' | tail -1)
			printf '%s\n' "$out" | grep -E '^  FAIL |rror' | head -n 12 | indent
			echo "${last:-no result line}" | cut -c1-110 | indent
			case "$last" in PASS*) ;; *) bad=1 ;; esac
		else
			echo "the functions not run: $JAVA_STATE" | indent
		fi
	fi
	[ $bad = 0 ] && pass "both kinds clear in different places is not clear, in both programs, each series frame, the single image's result screen and the folder's keep or list$([ $QUICK = 0 ] && echo ', and the functions run on set measurements')" \
	             || fail "the both kinds rule is not whole (above)"
}

check_series_words() {
	local f lab who fn text why bad=0 n=0
	for f in "${PROGRAMS[@]}"; do
		if [ "$f" = "$MANY" ]; then lab=many; else lab=single; fi
		split_functions "$f" "$TMP/fn/a$lab"
	done
	while IFS='~' read -r who fn text why; do
		[ -z "$who" ] && continue
		n=$((n + 1))
		if [ "$who" = js ]; then
			grep -qF -- "$text" "Shared scripts/Alignment choice.js" || { echo "Alignment choice.js: $why" | indent; bad=1; }
			continue
		fi
		for lab in single many; do
			[ "$who" = both ] || [ "$who" = "$lab" ] || continue
			if [ ! -f "$TMP/fn/a$lab/$fn" ]; then echo "$lab: no function $fn" | indent; bad=1; continue; fi
			grep -qF -- "$text" "$TMP/fn/a$lab/$fn" || { echo "$lab: $why ($fn)" | indent; bad=1; }
		done
	done <<< "$SERIES_HOOKS"
	[ $bad = 0 ] && pass "$n lines where they are called from: the series' tally, warn and words, the result screen's crop, the sampling rows, the Keep drift line, the sub-pixel offset saved, the .ome name, the log's line and the three small mismatches, and the series counted apart, frames taken, the drift as corrected, the Keep note and Calculate's caption" \
	             || fail "what a series says of itself is not whole (above)"
}

#----------------------------------------------------------------------------

for c in block between groovy brackets_balance duplicate_functions unclosed_strings \
		ijm_lint newarray_lead cr_bytes script_ascii script_es5 script_paths launcher name_once menu_entry \
		move_one_place open_images zip_once memory_checks zstacks series zt channel_positions kinds series_words engines info_kept agreement microscopes settings options; do
	run "$c"
done

printf '\n%-20s %-5s %s\n' check result note
for i in "${!CHECKS[@]}"; do printf '%-20s %-5s %s\n' "${CHECKS[$i]}" "${RESULTS[$i]}" "${NOTES[$i]}"; done
failed=0
for r in "${RESULTS[@]}"; do [ "$r" = FAIL ] && failed=1; done
exit $failed
