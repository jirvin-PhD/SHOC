# SHOC image alignment

SHOC (Structural High-pass Offset Correction) is a Fiji plugin that aligns the channels of fluorescence microscopy images to one reference channel, and corrects the drift of a time series. It works on flat images, z stacks, time series and z stacks over time, one image or a whole folder at once. By default each channel moves by whole pixels and is never resampled.

This is SHOC's source code, version 1.0.0, for developers: to read, change and build. To use SHOC, install it from its update site.

## Install SHOC to use it

1. In [Fiji](https://fiji.sc), choose **Help > Update**.
2. Choose **Manage update sites**, tick **SHOC image alignment**, and close the list.
3. Choose **Apply changes**, then restart Fiji.
4. Choose **Plugins > SHOC image alignment**.

`User guide.md` explains every window, setting and output file.

## What is here

| file or folder | what it is |
|---|---|
| `SHOC image alignment.js` | the launcher and its first window |
| `Align single image.ijm` | the program for one image |
| `Align many images.ijm` | the program for a folder of images |
| `Shared scripts/` | the windows, the image metadata reader and `Correlation.groovy`, the compiled cross-correlation |
| `plugins.config` | the entry in Fiji's Plugins menu |
| `ship.sh` | builds the plugin and puts it into a Fiji |
| `verify.sh`, `Checks/`, `IJM lint.awk` | the checks to run after a change |
| `User guide.md` | how to use SHOC. It is installed as `README.txt` |

## How the code works

The launcher asks for one image or many and starts one of the two programs. Each program opens the images, measures the offsets, shows them and writes the aligned copies.

| to read about | look at |
|---|---|
| measuring one offset | `MeasureOffset` in either program |
| preparing a channel for matching | `HighPass` and `NormalizeVariance` |
| the cross-correlation | `FullFieldCorrelate`, and `Shared scripts/Correlation.groovy` |
| whether a channel has enough structure to align | `StructureScore` |
| moving a channel | `MoveChannel` and `MoveOptions` |
| drift over time | `DriftSeries` and `SeriesChannels` |

The SHOC plaintext macro library (<https://doi.org/10.5281/zenodo.25759907>) has each step as a short macro of its own, which is the easier place to start reading.

## Change and build

`ship.sh` runs every check, compiles `Correlation.groovy`, and puts the plugin into the Fiji you name. That Fiji must be closed. Run it from this folder, in bash:

```bash
FIJI_DIR="/path/to/Fiji" bash ship.sh
```

`FIJI_DIR` is the folder that holds `jars` and `plugins`. On Windows, write it as `C:/path/to/Fiji`. If a check fails, nothing is copied.

It needs:

- **bash**. On Windows, use Git Bash, which comes with Git for Windows.
- **gawk**. Git for Windows includes it. On a Mac, `brew install gawk`.
- **[Fiji](https://fiji.sc) with Java included**, as its standard downloads have. SHOC is compiled with Fiji's own Java and Groovy. It was developed and tested with Fiji 2.18 (ImageJ 1.54p).

It is written for Windows, macOS and Linux, and tested on Windows 11.

| option | what it does |
|---|---|
| `--dry-run` | shows what would change and writes nothing |
| `--no-verify` | skips the checks |
| `--no-fiji` | skips starting Fiji to check the menu entry |
| `--remove` | takes SHOC out of that Fiji |

The build number is made from the installed files, so the same source always gives the same number. This source gives `78158988878b`. An installed SHOC keeps its number in `plugins/SHOC image alignment/Build.txt`.

To run the checks alone:

```bash
FIJI_DIR="/path/to/Fiji" bash verify.sh
```

`bash verify.sh --quick` checks the text only and needs no Fiji.

### Rules for a change

- **The two programs share functions by copy**, since ImageJ macros have no imports. Change a shared function in both programs. `verify.sh` lists any that differ.
- **The measurement is locked.** `verify.sh` fails if the ten functions and twelve constants that measure an offset change, because the published benchmark measured exactly that code. If you change them on purpose, test the accuracy again, then update `BLOCK_MD5` in `verify.sh`.
- **After changing `Correlation.groovy`, run `ship.sh`.** The programs use the compiled copy and stop if it does not match the source. `verify.sh` checks this file too, with `GROOVY_SHA256`.
- **Read the IJM Book of Laws** (<https://doi.org/10.5281/zenodo.25757456>) before writing ImageJ macro code. It records how the macro language really behaves.

## Run SHOC from a script

SHOC can run without its windows, which is how the published benchmark ran it. Put the answers in the Java property `channel.alignment.scripted`, then run a program with the plugin's folder as its argument. This macro aligns a two-channel image to channel 1. Change the three paths, then run it in Fiji from **Plugins > New > Macro**:

```
plugin = getDirectory("plugins") + "SHOC image alignment/";
answers = "file=C:/Images/cells.tif\n"
	+ "output=C:/Images/Aligned cells/\n"
	+ "corrections=channels\n"
	+ "offset=align\n"
	+ "types=F,F\n"
	+ "align=0,1\n"
	+ "reference=1\n"
	+ "choice=bright\n"
	+ "result=align\n"
	+ "save=save\n"
	+ "earlier=replace\n"
	+ "said=C:/Images/messages.txt\n";
call("java.lang.System.setProperty", "channel.alignment.scripted", answers);
runMacro(plugin + "Align single image.ijm", plugin);
```

- `types` and `align` take one value per channel, separated by commas. `types` is F for fluorescence and B for brightfield. `align` is 1 for each channel to align.
- `choice` and `result` take one value per channel being aligned. `choice` is `bright` when the channel's bright structures overlap the reference's, and `gaps` when they fill its dark areas.
- `said` is a text file that collects the messages SHOC would have shown.

The comment that starts *The harness's answers*, in each program, lists every answer it takes. Run one SHOC at a time, since two runs share a temporary file.

## Citing SHOC

Cite SHOC as <https://doi.org/10.5281/zenodo.25756899>. `CITATION.cff` holds the full citation.

Published separately:

| what | DOI |
|---|---|
| SHOC plaintext macro library | <https://doi.org/10.5281/zenodo.25759907> |
| Images, figure data and benchmark code | <https://doi.org/10.6084/m9.figshare.35524459> |
| FluoroMAP, the image analysis platform SHOC is part of | <https://doi.org/10.5281/zenodo.25755005> |

## License

Copyright (C) 2026 University of Rochester. SHOC is licensed under the GNU General Public License, version 3 or later (`LICENSE.txt`).
