#!/usr/bin/env bash
#
# ship.sh - stage SHOC image alignment into a Fiji installation, in the layout an
# update site would carry.
#
#   ./ship.sh              build and stage this folder into FIJI_DIR
#   ./ship.sh --dry-run    say what would be added, replaced and removed, run
#                          every check that needs no copy, write nothing
#   ./ship.sh --remove     take the plugin out of FIJI_DIR, nothing else
#   ./ship.sh --no-verify  skip verify.sh
#   ./ship.sh --no-fiji    skip the headless Fiji check of the menu label and
#                          the compiled correlation
#
# Options combine. Runs in bash on Windows (Git Bash), macOS and Linux, from any
# directory: it changes to its own folder. Uses no version control, so a git clone
# and an unpacked archive stage alike.
#
# NEEDS bash, gawk (verify.sh's) and a Fiji with its own JDK, as Fiji's downloads
# with Java have. FIJI_DIR is that Fiji's folder, the one that holds jars/ and
# plugins/. Always give it: there is no default.
#
# Writes in two places under FIJI_DIR, each the plugin's alone, named from
# plugins.config's label:
#     plugins/<label>/               the launcher, the two programs, Shared
#                                    scripts/, the compiled correlation's jar,
#                                    LICENSE.txt, README.txt, Build.txt
#     plugins/<label, _ for spaces>.jar   the Plugins menu entry: plugins.config
# Nothing else in FIJI_DIR is written, and FluoroMAP's four places are listed
# before and after the copy to show it. Temporary files go in one mktemp
# directory, removed on exit. NEVER UPLOADS: publishing is a person's decision.
#
# The programs load the compiled correlation from the jar this builds, run from
# the installation or from this folder alike. After editing
# Shared scripts/Correlation.groovy, close Fiji and run this again: a run from
# this folder beside a jar built from other source stops and says so. A running
# Fiji holds the jar open: Windows will not let it be replaced, and on macOS and
# Linux that Fiji goes on with the old one.
#
# Exits 1 if any check FAILs, 0 otherwise.

FIJI_DIR="${FIJI_DIR:-}"

DRY=0; REMOVE=0; NOVERIFY=0; NOFIJI=0
while [ $# -gt 0 ]; do
	case "$1" in
		--dry-run)   DRY=1 ;;
		--remove)    REMOVE=1 ;;
		--no-verify) NOVERIFY=1 ;;
		--no-fiji)   NOFIJI=1 ;;
		-h|--help)   awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0"; exit 0 ;;
		*) echo "unknown option: $1 (try --help)"; exit 2 ;;
	esac
	shift
done

#----------------------------------------------------------------------------
# What differs between Windows, macOS and Linux: all of it is here
#----------------------------------------------------------------------------

# This folder as Java reads it: C:/ form under Git Bash, whose own pwd says /c/
here() { pwd -W 2>/dev/null || pwd; }
# A path handed to Fiji inside a longer argument, which Git Bash does not convert
native() { if command -v cygpath > /dev/null 2>&1; then cygpath -w "$1"; else printf '%s\n' "$1"; fi; }
# What Java's class path is joined with
CPSEP=":"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) CPSEP=";" ;; esac
# A Mac may have shasum only
sha256() { if command -v sha256sum > /dev/null 2>&1; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
# Lines in a file, or in what is piped in. A Mac's wc pads its number with spaces
count() { awk 'END { print NR }' "$@"; }
# limit <seconds> <command>: stops it when the time is up. A Mac has no timeout
limit() {
	if command -v timeout > /dev/null 2>&1; then timeout "$@"; return; fi
	local seconds="$1" job watch status; shift
	"$@" &
	job=$!
	( sleep "$seconds"; kill "$job" ) > /dev/null 2>&1 &
	watch=$!
	wait "$job"; status=$?
	kill "$watch" 2>/dev/null
	return $status
}
# Every file under a folder with its size and time. A Mac's find has no -printf
listing() {
	if find "$1" -maxdepth 0 -printf '' 2>/dev/null; then find "$1" -printf '%p\t%s\t%T@\n'
	else find "$1" -exec stat -f '%N%t%z%t%Fm' {} +; fi
}
# Puts a file in its place. On macOS and Linux the old one is taken away first, so a
# running Fiji keeps what it has open; written over, it could crash that Fiji.
# Windows refuses while a Fiji holds it, and the check after the copy says so
put() { [ "$CPSEP" = ":" ] && rm -f "$2"; cp "$1" "$2"; }
# The JDK that compiles and packs the correlation: Fiji's own, the first under
# java/ that runs on this system, since one Fiji folder can hold several systems';
# then JAVA_HOME's; then the PATH's. Sets JAVA and JAR, both empty when there is none.
JAVA=""; JAR=""
find_jdk() {
	local jar java
	{ find "$FIJI/java" \( -path '*/bin/jar' -o -path '*/bin/jar.exe' \) 2>/dev/null | LC_ALL=C sort
	  [ -n "${JAVA_HOME:-}" ] && ls "$JAVA_HOME/bin/jar" "$JAVA_HOME/bin/jar.exe" 2>/dev/null
	  command -v jar; } > "$TMP/jdks"
	while IFS= read -r jar; do
		java="${jar%/*}/java"
		case "$jar" in *.exe) java="$java.exe" ;; esac
		"$java" -version > /dev/null 2>&1 < /dev/null || continue
		JAVA="$java"; JAR="$jar"
		return
	done < "$TMP/jdks"
}
# Fiji's launcher, and whether a Fiji is running
fiji_exe() {
	if [ "$CPSEP" = ";" ]; then ls "$FIJI"/fiji-windows-x64.exe "$FIJI"/ImageJ-win64.exe 2>/dev/null | head -n 1
	else ls "$FIJI/fiji" 2>/dev/null; fi
}
fiji_running() {
	if [ "$CPSEP" = ";" ]; then tasklist 2>/dev/null | grep -qiE '^(fiji-windows-x64|ImageJ-win64)\.exe'
	else pgrep -f 'fiji-(linux|macos)' > /dev/null 2>&1; fi
}

cd "$(dirname "$0")" || exit 2
SRC="$(here)"
[ -n "$FIJI_DIR" ] || { echo "give your Fiji's folder: FIJI_DIR=\"/path/to/Fiji\" bash ship.sh"; exit 2; }
FIJI="$(cd "$FIJI_DIR" 2>/dev/null && here)" || { echo "no Fiji at $FIJI_DIR. Give its folder: FIJI_DIR=\"/path/to/Fiji\" bash ship.sh"; exit 2; }
[ -d "$FIJI/jars" ] && [ -d "$FIJI/plugins" ] || { echo "not a Fiji installation (no jars/ or plugins/): $FIJI"; exit 2; }
case "$FIJI/" in "$SRC/"*) echo "FIJI_DIR is inside this folder: $FIJI"; exit 2 ;; esac

TMP="$(mktemp -d)" || exit 2
trap 'rm -rf "$TMP"' EXIT

# The plugin's name, read from plugins.config's one entry: the build's only
# source for it. The installed folder, the menu jar and the launcher's
# file name follow from it. The helper jar's and classes' names are internal
LABEL="$(grep -v '^#' plugins.config | sed -n 's/^Plugins, "\([^"]*\)", .*/\1/p' | head -n 1)"
[ -n "$LABEL" ] || { echo "plugins.config names no Plugins item"; exit 2; }
DEST="plugins/$LABEL"
# The menu entry's own jar. At plugins/ itself, with an underscore in its name:
# only such a jar's plain Plugins item is sorted among the other plugins, and a
# jar in a subfolder makes the folder a submenu
MENU_JAR="plugins/${LABEL// /_}.jar"
OURS=("$DEST" "$MENU_JAR")
# FluoroMAP's places in a Fiji that holds both: never written here
THEIRS=("plugins/FluoroMAP" "images/FluoroMAP" "lib/FluoroMAP" "plugins/FluoroMAP_.jar")
# One level under plugins/: Fiji's class path is plugins/*.jar and plugins/*/*.jar
JAR_DEST="$DEST/Channel-Alignment-helpers.jar"
STAMP_DEST="$DEST/Build.txt"
LAUNCHER="$LABEL.js"
CLASS="ChannelAlignmentCorrelation"
BUILD_CLASS="ChannelAlignmentBuild"

# What ships: this folder's path, then its place under DEST. The groovy source
# ships beside its compiled jar (GPL section 6); its name has no underscore, so
# it is no menu item
PLAN=(
	"$LAUNCHER|$LAUNCHER"
	"Align single image.ijm|Align single image.ijm"
	"Align many images.ijm|Align many images.ijm"
	"Shared scripts/Alignment choice.js|Shared scripts/Alignment choice.js"
	"Shared scripts/Options sheet.js|Shared scripts/Options sheet.js"
	"Shared scripts/Corrections window.js|Shared scripts/Corrections window.js"
	"Shared scripts/End of run.js|Shared scripts/End of run.js"
	"Shared scripts/Offsets plot.js|Shared scripts/Offsets plot.js"
	"Shared scripts/Offsets windows.js|Shared scripts/Offsets windows.js"
	"Shared scripts/Image metadata.js|Shared scripts/Image metadata.js"
	"Shared scripts/Sampling calculator.js|Shared scripts/Sampling calculator.js"
	"Shared scripts/Program settings.js|Shared scripts/Program settings.js"
	"Shared scripts/Image agreement.js|Shared scripts/Image agreement.js"
	"Shared scripts/Correlation.groovy|Shared scripts/Correlation.groovy"
	"LICENSE.txt|LICENSE.txt"
	"User guide.md|README.txt"
)
# Here, and not shipped, each for a named reason. A name ending in / leaves out
# its folder, every file in it
LEFT_OUT=(
	"plugins.config|packed, alone, into $MENU_JAR"
	"Checks/|the build checks, which verify.sh runs"
	"ship.sh|this script"
	"verify.sh|a build check"
	"IJM lint.awk|a build check, verify.sh's ijm_lint"
	"README.md|for whoever builds or edits the plugin"
	"CITATION.cff|for whoever cites it"
)

#----------------------------------------------------------------------------
# Bookkeeping, as verify.sh's
#----------------------------------------------------------------------------

CHECKS=(); RESULTS=(); NOTES=()
record() { CHECKS+=("$CUR"); RESULTS+=("$1"); NOTES+=("$2"); printf '    => %s  %s\n' "$1" "$2"; }
pass()   { record PASS "$*"; }
fail()   { record FAIL "$*"; }
skip()   { record SKIP "$*"; }
section() { CUR="$1"; printf '\n== %s\n' "$1"; }
failed_yet() { local c; for c in "${RESULTS[@]}"; do [ "$c" = FAIL ] && return 0; done; return 1; }

#----------------------------------------------------------------------------
# --remove: our two places, nothing else
#----------------------------------------------------------------------------

if [ $REMOVE = 1 ]; then
	printf '%s\n' "${OURS[@]}" | while IFS= read -r d; do
		[ -e "$FIJI/$d" ] || continue
		echo "remove $d"
		[ $DRY = 1 ] || rm -rf "$FIJI/$d"
	done
	exit 0
fi

echo "from:   $SRC"
echo "into:   $FIJI"

#----------------------------------------------------------------------------
# verify.sh on this folder
#----------------------------------------------------------------------------

section verify
if [ $NOVERIFY = 1 ]; then skip "--no-verify"
elif FIJI_DIR="$FIJI" "$BASH" verify.sh > "$TMP/verify.log" 2>&1; then pass "verify.sh, every check"
else tail -n 25 "$TMP/verify.log"; fail "verify.sh FAILs here: fix that first"
fi

#----------------------------------------------------------------------------
# Every file here ships or is left out by name
#----------------------------------------------------------------------------

section files
: > "$TMP/plan"; missing=""
for p in "${PLAN[@]}"; do
	s="${p%%|*}"; d="$DEST/${p#*|}"
	[ -f "$s" ] || missing="$missing [$s]"
	printf '%s\t%s\n' "$s" "$d" >> "$TMP/plan"
done
# Less what git and a file browser keep in a folder
find . -type f ! -path './.git*' ! -name .DS_Store ! -name Thumbs.db ! -name desktop.ini | sed 's|^\./||' | LC_ALL=C sort > "$TMP/here"
cut -f1 "$TMP/plan" > "$TMP/named"
for p in "${LEFT_OUT[@]}"; do
	n="${p%%|*}"
	case "$n" in
		*/) awk -v d="$n" 'index($0, d) == 1' "$TMP/here" >> "$TMP/named" ;;
		*) echo "$n" >> "$TMP/named" ;;
	esac
done
LC_ALL=C sort -o "$TMP/named" "$TMP/named"
unnamed="$(LC_ALL=C comm -23 "$TMP/here" "$TMP/named")"
if [ -n "$missing" ]; then fail "to ship but not here:$missing"
elif [ -n "$unnamed" ]; then printf '%s\n' "$unnamed" | sed 's/^/      /'; fail "files no rule names: ship each or name why it is left out"
else pass "$(count "$TMP/plan") files to ship, $(( $(count "$TMP/here") - $(count "$TMP/plan") )) left out by ${#LEFT_OUT[@]} rules"; fi

#----------------------------------------------------------------------------
# The stamp: a hash of everything that ships, so a build from the same sources
# is the same build, byte for byte
#----------------------------------------------------------------------------

STAMP="$(cut -f1 "$TMP/plan" | while IFS= read -r f; do printf '%s  %s\n' "$(sha256 "$f" | cut -d' ' -f1)" "$f"; done | sha256 | cut -c1-12)"
printf '%s\n' "$STAMP" > "$TMP/Build.txt"
echo "build:  $STAMP"

#----------------------------------------------------------------------------
# The compiled correlation: Correlation.groovy and the build class, with
# Fiji's own Groovy, against Fiji's own jars (JTransforms among them), into one
# jar; then its bytecode: no INVOKEDYNAMIC in correlate
#----------------------------------------------------------------------------

section jar
find_jdk
mkdir -p "$TMP/jar/src" "$TMP/jar/classes" "$TMP/menu"
cp "Shared scripts/Correlation.groovy" "$TMP/jar/src/"
SOURCES="Correlation.groovy=$(sha256 "Shared scripts/Correlation.groovy" | cut -d' ' -f1)"
# What CorrelationLoad checks the jar against: STAMP, which an installation's
# Build.txt must equal, and SOURCES, the helper's name and SHA-256, which this
# folder's Shared scripts/ must match. "public" makes each a field
printf "class %s {\n\tpublic static final String STAMP = '%s'\n\tpublic static final String SOURCES = '%s'\n}\n" \
	"$BUILD_CLASS" "$STAMP" "$SOURCES" > "$TMP/jar/src/$BUILD_CLASS.groovy"
if [ -z "$JAR" ]; then fail "no JDK that runs here under $FIJI/java, in JAVA_HOME or on the PATH: the correlation cannot be compiled and packed (use a Fiji download that includes Java)"
elif ! ls "$FIJI"/jars/jtransforms-*.jar >/dev/null 2>&1; then fail "no jars/jtransforms-*.jar in this Fiji: the correlation needs it"
elif ! "$JAVA" -cp "$FIJI/jars/*$CPSEP$FIJI/plugins/*" org.codehaus.groovy.tools.FileSystemCompiler \
		-d "$TMP/jar/classes" "$TMP/jar/src/"*.groovy > "$TMP/jar/compile.log" 2>&1; then
	tail -n 20 "$TMP/jar/compile.log"; fail "the correlation does not compile with Fiji's Groovy"
else
	bad=""
	for c in "$CLASS" "$BUILD_CLASS"; do [ -f "$TMP/jar/classes/$c.class" ] || bad="$bad [no $c.class]"; done
	# A fixed date makes a jar a function of its contents
	"$JAR" --create --date="2000-01-01T00:00:00Z" --file "$TMP/jar/Channel-Alignment-helpers.jar" \
		-C "$TMP/jar/classes" . || bad="$bad [jar failed]"
	cp plugins.config "$TMP/menu/plugins.config"
	"$JAR" --create --date="2000-01-01T00:00:00Z" --file "$TMP/menu/$(basename "$MENU_JAR")" \
		-C "$TMP/menu" plugins.config || bad="$bad [jar failed on the menu entry]"
	if [ -z "$bad" ]; then pass "$(ls "$TMP/jar/classes" | count) classes in $JAR_DEST; the menu entry in $MENU_JAR"
	else fail "not packed:$bad"; fi

	# Checked after any edit of the correlation: ASM's Textifier
	# finds no INVOKEDYNAMIC in correlate, the per-pixel method
	ASM=""
	for j in asm asm-util asm-tree asm-analysis; do ASM="$ASM$(ls "$FIJI"/jars/$j-[0-9]*.jar 2>/dev/null | head -n 1)$CPSEP"; done
	if "$JAVA" -cp "$ASM" org.objectweb.asm.util.Textifier "$TMP/jar/classes/$CLASS.class" > "$TMP/textify.txt" 2>/dev/null; then
		awk '
			/^  [a-z].*\(/ { m = $0; sub(/^ +/, "", m); n = m; sub(/\(.*/, "", n); sub(/.* /, "", n) }
			/INVOKEDYNAMIC/ { c[n]++ }
			END { for (x in c) print "      " c[x] " INVOKEDYNAMIC in " x; exit (c["correlate"] > 0) }' "$TMP/textify.txt" > "$TMP/indy.txt"
		ok=$?
		cat "$TMP/indy.txt"
		if ! grep -q '^  .*correlate(' "$TMP/textify.txt"; then fail "no method correlate in $CLASS: the check would test nothing"
		elif [ $ok = 0 ]; then pass "no INVOKEDYNAMIC in correlate"
		else fail "INVOKEDYNAMIC in correlate: a subscript or dynamic call in the per-pixel loop"; fi
	else fail "ASM's Textifier did not run on $CLASS.class"; fi
fi

#----------------------------------------------------------------------------
# The layout's own rules
#----------------------------------------------------------------------------

# 0 when the Updater checksums a file at this Fiji-relative path: its
# directory-plus-extension table. A file it does not carry is never uploaded
carried() {
	local b="${1##*/}" ext=""
	case "$b" in *.*) ext="${b##*.}" ;; esac
	case "$1" in
		plugins/*) case "$ext" in jar|class|txt|ijm|py|rb|clj|js|bsh|groovy|gvy) return 0 ;; esac ;;
	esac
	return 1
}

section layout
{ cut -f2 "$TMP/plan"; echo "$STAMP_DEST"; echo "$JAR_DEST"; echo "$MENU_JAR"; } | LC_ALL=C sort > "$TMP/dests"
bad="$(while IFS= read -r d; do carried "$d" || echo "$d"; done < "$TMP/dests")"
if [ -z "$bad" ]; then pass "an update site would carry every file at its place"
else echo "$bad" | sed 's/^/      /'; fail "files an update site would never carry"; fi

bad="$(grep -E '(^|/)\.' "$TMP/dests")"
if [ -z "$bad" ]; then pass "no dotfile"; else echo "$bad" | sed 's/^/      /'; fail "dotfiles"; fi

bad="$(grep -v -x -F "$MENU_JAR" "$TMP/dests" | awk -F/ '$NF ~ /_/')"
if [ -z "$bad" ]; then pass "no underscore in a name but the menu entry's jar's"
else echo "$bad" | sed 's/^/      /'; fail "each would be a second Plugins menu item that bypasses the launcher"; fi

bad=""
while IFS= read -r d; do
	for t in "${THEIRS[@]}"; do case "$d" in "$t"|"$t"/*) bad="$bad [$d]" ;; esac; done
done < "$TMP/dests"
if [ -z "$bad" ]; then pass "no file goes in FluoroMAP's places"; else fail "in FluoroMAP's places:$bad"; fi

#----------------------------------------------------------------------------
# What changes in FIJI_DIR
#----------------------------------------------------------------------------

section changes
{ cat "$TMP/plan"; printf '%s\t%s\n' "@stamp" "$STAMP_DEST" "@jar" "$JAR_DEST" "@menu" "$MENU_JAR"; } > "$TMP/all"
srcof() {
	case "$1" in
		"@stamp") echo "$TMP/Build.txt" ;;
		"@jar")   echo "$TMP/jar/Channel-Alignment-helpers.jar" ;;
		"@menu")  echo "$TMP/menu/$(basename "$MENU_JAR")" ;;
		*)        echo "$SRC/$1" ;;
	esac
}
: > "$TMP/new"; : > "$TMP/changed"; same=0
while IFS=$'\t' read -r s d; do
	from="$(srcof "$s")"
	if [ ! -e "$FIJI/$d" ]; then printf '%s\t%s\n' "$from" "$d" >> "$TMP/new"
	elif ! cmp -s "$from" "$FIJI/$d"; then printf '%s\t%s\n' "$from" "$d" >> "$TMP/changed"
	else same=$((same + 1)); fi
done < "$TMP/all"
: > "$TMP/stale"
for d in "${OURS[@]}"; do [ -e "$FIJI/$d" ] && ( cd "$FIJI" && find "$d" -type f ) >> "$TMP/stale"; done
LC_ALL=C sort -o "$TMP/stale" "$TMP/stale"
LC_ALL=C comm -23 "$TMP/stale" "$TMP/dests" > "$TMP/stale2"
cut -f2 "$TMP/new" | sed 's/^/      new     /'
cut -f2 "$TMP/changed" | sed 's/^/      replace /'
sed 's/^/      remove  /' "$TMP/stale2"
pass "$(count "$TMP/new") new, $(count "$TMP/changed") replaced, $(count "$TMP/stale2") removed, $same unchanged"

# FluoroMAP's places, listed with sizes and times, to compare after the copy
theirs() { local t; for t in "${THEIRS[@]}"; do [ -e "$FIJI/$t" ] && ( cd "$FIJI" && listing "$t" ); done | LC_ALL=C sort; }

#----------------------------------------------------------------------------
# Copy only what differs, so an unchanged file keeps its time
#----------------------------------------------------------------------------

section copy
if [ $DRY = 1 ]; then skip "--dry-run: nothing written"
elif failed_yet; then skip "a check FAILed: nothing written"
else
	theirs > "$TMP/theirs.before"
	cat "$TMP/new" "$TMP/changed" | while IFS=$'\t' read -r from d; do
		mkdir -p "$FIJI/$(dirname "$d")" && put "$from" "$FIJI/$d" || echo "      could not write $d"
	done
	while IFS= read -r d; do rm -f "$FIJI/$d"; done < "$TMP/stale2"
	[ -d "$FIJI/$DEST" ] && find "$FIJI/$DEST" -type d -empty -delete
	bad=0
	while IFS=$'\t' read -r s d; do cmp -s "$(srcof "$s")" "$FIJI/$d" || { echo "      differs: $d"; bad=1; }; done < "$TMP/all"
	if [ $bad = 0 ]; then pass "every staged file equals its source"
	else fail "the staged tree differs from the source: if the jar is among them, a running Fiji holds it open; close every Fiji on this installation and run again"; fi
	theirs > "$TMP/theirs.after"
	if cmp -s "$TMP/theirs.before" "$TMP/theirs.after"; then pass "FluoroMAP's places unchanged: $(count "$TMP/theirs.after") entries, the same sizes and times"
	else diff "$TMP/theirs.before" "$TMP/theirs.after" | head -n 10 | sed 's/^/      /'; fail "FluoroMAP's places changed during the copy (above)"; fi
fi

#----------------------------------------------------------------------------
# A headless Fiji on the installation: the menu label is unique and is ours,
# nothing else of ours is a command, and the compiled correlation loads with
# the stamp the programs will check
#----------------------------------------------------------------------------

section fiji
FIJI_EXE="$(fiji_exe)"
if [ $NOFIJI = 1 ]; then skip "--no-fiji"
elif [ $DRY = 1 ] || failed_yet; then skip "nothing staged to check"
elif [ -z "$FIJI_EXE" ]; then skip "no Fiji launcher in $FIJI"
elif fiji_running; then skip "another Fiji is running: one Fiji at a time; run again when it ends"
else
	cat > "$TMP/menu check.ijm" <<'EOF'
// ship.sh's menu check: one line a finding, then a last-line marker.
// Argument: <output file>|<the menu label>
mcArgs = split(getArgument(), "|");
mcOut = mcArgs[0];
mcLabel = mcArgs[1];
mcCode = "var r = ''; var L = '" + mcLabel + "';"
	+ "var cmds = Packages.ij.Menus.getCommands();"
	+ "if (cmds == null) { r = 'NOMENUS\\n'; } else {"
	+ "  r = 'commands=' + cmds.size() + '\\n';"
	+ "  var e = cmds.keys();"
	+ "  while (e.hasMoreElements()) {"
	+ "    var k = '' + e.nextElement(); var v = '' + cmds.get(k);"
	+ "    if (k.toLowerCase() == L.toLowerCase()) r = r + 'label=' + k + '|' + v + '\\n';"
	+ "    if (v.indexOf(L + '/') >= 0 || v.indexOf(L.split(' ').join('_')) >= 0 || v.indexOf('ChannelAlignment') >= 0) r = r + 'ours=' + k + '|' + v + '\\n';"
	+ "  }"
	+ "}"
	+ "try {"
	+ "  var cl = Packages.ij.IJ.getClassLoader();"
	+ "  var b = Packages.java.lang.Class.forName('ChannelAlignmentBuild', true, cl);"
	+ "  r = r + 'stamp=' + b.getField('STAMP').get(null) + '\\n';"
	+ "  var o = Packages.java.lang.Class.forName('ChannelAlignmentCorrelation', true, cl).newInstance();"
	+ "  r = r + 'class=' + o.getClass().getName() + '\\n';"
	+ "} catch (x) { r = r + 'classerror=' + x + '\\n'; }"
	+ "r;";
mcGot = eval("script", mcCode);
File.saveString(mcGot + "MENU CHECK DONE\n", mcOut);
EOF
	out="$TMP/menu check.txt"
	limit 300 nice -n 10 "$FIJI_EXE" --heap=4g -Dimagej.updater.disableAutocheck=true --headless --console \
		-macro "$(native "$TMP/menu check.ijm")" "$(native "$out")|$LABEL" > "$TMP/fiji.log" 2>&1
	want="ij.plugin.Macro_Runner(\"$LABEL/$LAUNCHER\")"
	if [ "$(tail -n 1 "$out" 2>/dev/null)" != "MENU CHECK DONE" ]; then tail -n 15 "$TMP/fiji.log" | sed 's/^/      /'; fail "the headless check did not finish"
	else
		sed '$d' "$out" | sed 's/^/      /'
		labels="$(grep -c '^label=' "$out")"; ours="$(grep -c '^ours=' "$out")"
		if grep -q '^NOMENUS' "$out"; then skip "this Fiji builds no menus headless: confirm Plugins > $LABEL at the GUI"
		elif [ "$labels" != 1 ] || [ "$(grep '^label=' "$out")" != "label=$LABEL|$want" ]; then fail "the label \"$LABEL\" is not one command, ours"
		elif [ "$ours" != 1 ]; then fail "$ours commands run $LABEL's files, not 1"
		# ImageJ keeps the first of two commands of one label and warns of the
		# second: ours first would hide another plugin's
		elif grep -iE 'duplicate|conflict' "$TMP/fiji.log" | grep -qi "$LABEL"; then grep -iE 'duplicate|conflict' "$TMP/fiji.log" | sed 's/^/      /'; fail "ImageJ warned of a second \"$LABEL\" (above)"
		else pass "\"$LABEL\" is one command among $(sed -n 's/^commands=//p' "$out"), and runs the launcher"; fi
		if [ "$(sed -n 's/^stamp=//p' "$out")" = "$STAMP" ] && grep -q "^class=$CLASS\$" "$out"; then pass "the compiled correlation loads, stamped $STAMP"
		else fail "the compiled correlation does not load with this build's stamp (above)"; fi
	fi
fi

#----------------------------------------------------------------------------
# Summary
#----------------------------------------------------------------------------

printf '\n%-8s %-5s %s\n' check result note
for i in "${!CHECKS[@]}"; do printf '%-8s %-5s %s\n' "${CHECKS[$i]}" "${RESULTS[$i]}" "${NOTES[$i]}"; done
failed=0; failed_yet && failed=1
if [ $failed = 0 ] && [ $DRY = 0 ]; then
	echo
	echo "Staged build $STAMP. Restart Fiji for Plugins > $LABEL."
	echo "Nothing was uploaded: publishing is a person's decision."
fi
exit $failed
