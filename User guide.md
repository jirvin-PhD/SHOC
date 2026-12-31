# SHOC image alignment

SHOC is Structural High-pass Offset Correction. It aligns the channels of fluorescence images to one
reference channel, and corrects the drift of a time series, every frame to frame 1. By default the
shifts are whole pixels: pixels are moved, never resampled, so every value in the aligned image is a
value the camera recorded. Align to decimal resamples the moved channels instead, for display and
tracking.

It is FluoroMAP's channel alignment as a plugin of its own. The measurement is FluoroMAP's, unchanged.

## Installing

SHOC image alignment needs Fiji (https://fiji.sc) and installs from its update site:

1. In Fiji, choose **Help > Update**.
2. Choose **Manage update sites**, tick **SHOC image alignment**, and close the list.
3. Choose **Apply changes**, then restart Fiji.
4. Choose **Plugins > SHOC image alignment**.

## Using it

SHOC image alignment starts only when no image is open in Fiji, since it closes every open image
as it works, without saving it. With an image open it names the open images and stops, leaving
them as they are.

While it runs, Fiji's Console stays shut, so lines that Fiji or Java print as errors do not open it
over SHOC's windows. Nothing is lost: everything printed meanwhile is in the Console once the run
ends, under Window > Console, which does nothing until then.

The first window asks two things, each a pair of buttons in one section, and Proceed waits until
both are answered. Align to integer is on to start.

- **How many images.** A *single image* is one file, every channel in it. *Many images* is every
  image below an experiment folder, at any depth.
- **Align to integer or Align to decimal.** *Align to integer*, the default, moves each channel by
  whole pixels and never resamples. Each channel's leftover sub-pixel offset is recorded, so a
  measurement made from coordinates, such as a distance between centroids or a track, can add it
  back. *Align to decimal* resamples each moved channel to its exact sub-pixel shift by Bicubic
  interpolation. It is for display and tracking, not for intensity measurements: interpolation
  changes the moved channel's noise and blunts bright peaks.

Beside Align to integer or Align to decimal, the amber **Resampling calculator** button opens a
calculator that says whether images are sampled finely enough for a sub-pixel shift to be faithful.
Undersampled images must always use Align to integer. Type in the pixel calibration, the numerical
aperture, the microscope (Widefield, Confocal or Spinning disk, with Widefield for a light sheet)
and each channel's wavelength, or press **Read image metadata**, under them, and choose one image,
and the fields fill from what its file states: a microscope's own file through Bio-Formats, an
ImageJ TIFF from its Info text. Each channel shows the one wavelength its microscope uses, Emission
(nm) for Widefield and Spinning disk and Excitation (nm) for Confocal. Switching the microscope
swaps the field and keeps what each held. A field the file leaves out shows `not stated` and every
field stays editable. For each channel it gives the minimum sampling, the largest pixel that meets
the Nyquist criterion (widefield, light sheet and spinning disk emission ÷ (4 × NA), confocal
excitation ÷ (8 × NA)), beside the actual sampling, the image's pixel calibration. When the actual
sampling is larger, the image is undersampled. Meeting Nyquist is necessary, not sufficient. Each
channel's **Type**, Fluorescence or Brightfield, is set as a run sets it: Brightfield when its file
states transmitted light or a brightfield, DIC or phase contrast method, or when its name says BF,
DIC, Brightfield or Trans, typed in too. A type chosen there stays until the next read. A
brightfield channel's minimum sampling is the wavelength of its light ÷ (4 × NA), on a confocal too,
since transmitted light passes no pinhole: with white light its shortest, 400 nm, and on a confocal
the laser line, in its Excitation field. A brightfield channel is moved only with a time series'
drift. The calculator advises only: it sets nothing. It opens over the first window, which waits
behind it with its choices as they are.

At the bottom right, **Program settings** opens the settings every run uses (*Program settings*,
below), and **Calculate channel offset from beads** opens its own window instead (*Calculate
channel offset from beads*, below).

Proceed then asks for the image. For a single image, **Choose image** opens a file chooser. For
many images, **Choose experiment folder** opens a folder chooser, then **Choose representative
image** opens a file chooser in that folder. The representative image is one typical image: its
file type picks the images to align, and its channels and kind set the corrections offered. A
folder or image that cannot be used is said in red on the window, which asks again.

For many images, **Images to correct** comes next. It says how many images will be corrected:
every image of the representative's file type in the folder and its subfolders, each series of a
multi-series file counted as one image, except those of another kind or channel count than the
representative and those that cannot be read, which are skipped. It says how many are in
subfolders, gives the count for each folder and says how many will be skipped. **Confirm**
continues to the corrections. **Cancel** stops without saving.
Calculate channel offset from beads, which corrects no image, lists the images it found just
before measuring them.

### The corrections

The corrections window names the image in its title and, for a z stack or a time series, says what
the file holds, for example "Time series, 120 frames 3.68 s apart". It shows one plane of the image
and offers two corrections, either or both:

- **Channel alignment** aligns the channels to a reference channel, by one of two kinds of offset:
  - A *per-image offset* is random and comes from the hardware: when the turret swaps filter cubes
    between channels, each cube seats a little differently, so the offset changes from image to
    image, and it is measured on each image.
  - A *deterministic offset* is the same in every image, as through one multiband cube: it is
    measured once on a reference sample, such as beads, by Calculate channel offset from beads, then
    applied. The window says when the last offsets were calculated and from which sample.
- **Drift correction** aligns every frame of a time series to frame 1.

A correction the file cannot take is greyed, read from its header before the image is opened
whole: Channel alignment needs two channels or more, Drift correction more than one frame. An
image with neither says there is nothing to align, and Proceed stays off until a correction is
ticked. Which channels are fluorescence and which brightfield is set on the channel screen after
it, so a file that marks a fluorescence channel as transmitted light can still be set right there.
For many images, the representative image's corrections are every image's, and images of another
kind are skipped and listed.

On a time series the two together correct each frame's drift and each channel's match in it
(*Time series*). Channel alignment alone corrects no drift, for a series whose whole-field motion
is the result. Drift correction alone aligns no channel (*Drift correction alone*).

### Per-image offset

The image or every image is measured, the channels chosen as below, and the **offsets plot** shows
each channel's shift, a series' on frame 1, before anything is written. Apply offsets writes the
aligned copy. Cancel writes nothing.

- Single image: say on the channel screen what each channel is, which to align and which is the
  reference, look at the choice where the two kinds of match disagree, and choose Align or Do not
  align per channel on the result screen.
- Many images: say on the channel screen what each channel is and which to align. Every image of the
  representative's file type below the folder is found. Where the two kinds of match disagree, the
  choice is shown on the images where they differ most, and images whose shift stands out are shown
  for a look. Flat images and z stacks are cropped alike, by the largest shift in the set. Each
  time series is cropped by its own largest move each way, so aligned series can differ in size.

With Align to decimal, when a move is part of a pixel, the crop takes 2 px more on every side than
the whole pixels of the moves call for, since ImageJ's Bicubic turns bilinear at the image's edge.
Flat images and z stacks are still cropped alike on both sides, and a series each way by its own
moves. That holds in every path: one image or many, flat images, z stacks or series, Per-image
offset, Deterministic offset or Drift correction alone.

### Deterministic offset

Moves every channel by one offset, the same in every image. Flat images and z stacks are cropped
alike, by the largest. A time series is cropped by its own largest move each way, its drift
included when Drift correction is ticked too, as for Per-image offset. With Drift correction the
drift is measured on the offsets' reference channel, so that channel must be a fluorescence
channel, as it always is in the offsets Calculate channel offset from beads saves. The offsets come
from one of three places, asked in a window of their own:

- typed in, one x, y per channel, the reference held at 0, 0: whole pixels, or decimals with
  Align to decimal
- a saved offsets folder, one a Calculate channel offset from beads run wrote
- the last calculated offsets, which Calculate channel offset from beads keeps in the plugin's
  settings file

With Align to decimal, saved and last offsets move each channel by its sub-pixel median. With
Align to integer they move it by its whole pixels, and the rest is recorded as the leftover.

The offsets hold only for images taken through the same filter cubes and objective, at the same
wavelengths, with the channels in the same order. The acquisition check (below) compares the images
of one run with that run's representative image. Whether the images an offset is applied to were
taken as the reference sample was, the program cannot check. The offsets are shown on the offsets
plot, with that warning, before anything is applied. Offsets from a saved folder also show each
image of the run that calculated them. Offsets for another number of channels than the image has
are refused.

### Drift correction alone

Drift correction without Channel alignment corrects a time series' drift and aligns no channel. The
drift is measured as when both are ticked: the reference channel's frames against its frame 1,
never against the frame before, by the bright match, a frame whose match is not clear taking the
nearest clear frame's answer (*Time series*). Every channel of a frame, brightfield included, moves
by it alike. A z stack over time is measured in each frame on the reference channel's own sharpest
slice.

The channel screen asks each channel's type and the reference, with the search range. No channel
is aligned, so it has no Align boxes, and
nothing that asks about the channels' matches appears: no choice of bright or gaps, no outlier
review for many images, no result screen for one. The offsets plot, `Frame drift.csv`, the record,
the summary and the end message say every channel was moved by the drift, and the record, the
summary and the end message name each one.

The drift is measured on a fluorescence channel, the reference, suggested as for Per-image offset.
A brightfield channel is never the reference and never aligned, but it is carried: it moves by the
drift measured on the fluorescence channel, in every frame and every slice, with Drift correction
alone and with both corrections. A series of brightfield alone has no fluorescence channel to
measure the drift on, and is refused in words.

A time series with one channel has no channel to align, so its corrections window greys Channel
alignment, and it takes Drift correction alone. Its one channel is the reference, so a series of
one brightfield channel is refused.

### Calculate channel offset from beads

The first window's bottom-right button. Its own window asks Single image or Many images, then the
image, or the folder and the representative image, as above, then, for many images, the
acquisition check, then the channel screen. There is no Align to integer or Align to decimal
question, since no image is written. It measures as Per-image offset does, on a reference sample,
shows the offsets plot, and saves one offset per channel: the median over the images, for many,
both to a fraction of a pixel and in whole pixels. Deterministic offset moves by whichever its own
Align to integer or Align to decimal choice says. On the result screen for one image, the second
picture is captioned "Moved as marked", not as saved, with the crop it is shown under.

A time series is measured on frame 1 and a z stack on its sharpest slice. A time series with one
channel has no channel to align, and is refused in words.

### The acquisition check

With many images, before any image is measured or moved, every image's acquisition is compared
with the representative image's, as its file states it: a microscope's own file through
Bio-Formats, an ImageJ TIFF from its Info text. The **Acquisition check** window offers only what
the representative image states:

- ticked to start, the settings that can move a channel: each channel's identity (its name,
  excitation, emission and light source wavelength), each channel's filter cube, the objective and
  the pixel calibration
- unticked to start, the settings that change brightness only: exposure, light level, detector gain
  and offset, and pinhole

Numbers agree within 1%, wavelengths to the nearest nm, names and cubes exactly. An image that
states none of a setting is never a disagreement. Where any image differs on a ticked setting, the
**Image exclusion** window lists each disagreement with the number of images it names, every row on
Exclude to start and Keep beside it, and View shows those images with the differing values marked.
An excluded image is not measured, moved or written. The representative image is never excluded.
When every image agrees, nothing is shown. An image with another number of channels is not
compared: it is skipped, and listed, when it is opened.

Calculate channel offset from beads compares the reference sample's images with the representative
image chosen among them, and Deterministic offset the images it moves with theirs. A setting a file
states two ways is not compared for that image, and the record counts such images.

### The search range

Per-image offset, Drift correction alone and Calculate channel offset from beads look for each
shift up to the search range, the Search range in Program settings (below), 100 px unless it is
changed there. The channel screen can change it for one run, for one image or many. Deterministic
offset has no channel screen, so with Drift correction it matches the drift within the Search range
in Program settings. Larger values find larger shifts, but take longer and can find false matches
where little of the image overlaps. An image must be more than twice the search range on its short
side. The record gives the range used.

### Program settings

**Program settings**, at the bottom of the first window, sets five numbers that every run uses. It
opens over the first window, which waits behind it with its choices as they are. Each setting has
its default beside it and one line saying what it does:

| Setting | Default | What it does |
|---|---|---|
| Search range | 100 px | The largest shift looked for, each way. The channel screen can change it for one run |
| High-pass filter | 2 px | Sigma of the Gaussian blur subtracted from each channel before matching |
| Structure score cutoff | 5 | Below it a channel is not measured, and a reference below it aligns nothing |
| Candidate margin | 2 | A shift is clear when its peak is at least this many times the runner-up's |
| Outlier distance | 5 px | Many images only: at review, shifts farther than this from the median are outliers |

**Save** keeps the values for every later run and closes the window. **Restore defaults** fills in
the defaults and saves nothing until Save. **Cancel** closes the window and keeps what was saved
before. A value the window cannot take is said in red under the settings, and nothing is saved.
The search range is a whole number of pixels, 1 or more, the high-pass filter 0.1 px or more, the
structure score cutoff 0 or more, the candidate margin 1 or more and the outlier distance more than
0 px. Each run's record lists the settings it used, with the default beside any that was changed,
such as "Structure score cutoff: 3 (default 5)".

The settings are kept in `SHOC image alignment.txt` in ImageJ's preferences folder, which a run
writes with the defaults when there is none. It is plain text, one `key=value` line each:
`OffsetSearchRange`, `BackgroundFlattening` (the high-pass filter), `ShiftCandidateMargin`,
`AlignmentOutlierDistance` and `STRUCTURE_MIN` (the structure score cutoff). A script can write it
in place of the window. A value the window would refuse is taken as its default, and deleting the
file returns every setting to its default. The same file keeps the last calculated offsets
(*Deterministic offset*, above), which Program settings leaves as they are.

### Opened by another program

FluoroMAP opens three of these windows from its own settings sheet, and the program that opens one
says what it shows. Opened from SHOC, each window is as described above.

- **Program settings** can keep the five settings in that program's settings file, under its own
  key names, with its own line under a setting. Save then writes that file as the program does:
  each setting's line replaced where it stands, a setting the file lacks added at the end, and
  every other line kept. The rules and the defaults are SHOC's.
- **The Resampling calculator** can open already filled from an image, for the channels it is
  given, each row named by its channel number in the file and by the name given. A pixel
  calibration given is used in place of the file's. A conflict in the file about a channel not
  shown, or about the pixel calibration given, is not said. It still advises only.
- **Deterministic offset's offsets window** can offer the bead calculation first, beside the three
  places above. Chosen, the table empties, and the program that opened it calculates the offsets
  after Continue. The last calculated offsets are the ones that program gives.

Where a window's words name Align to integer, Align to decimal or Calculate channel offset from
beads, the program that opens it can give its own names in their place.

## What is written

Beside what was chosen, never inside it:

| kind | folder |
|---|---|
| Many images | `Aligned <folder name>/`, a copy of the experiment folder's tree, each image saved aligned as a TIFF under its own name |
| Single image | `Aligned <image name>/`, the aligned image as a TIFF under its own name |
| Calculate channel offset from beads | `Offsets <folder or image name>/`, holding `Channel offsets.csv`, the file Deterministic offset reads |

An OME-TIFF's aligned copy is an ImageJ TIFF, so its name loses ".ome": `cells.ome.tif` is written
as `Aligned cells/cells.tif`, or as `cells.tif` in many images' tree. Where another file in its
folder has the same name before its extension, ".ome" is kept, so the two copies stay apart.

Each holds `SHOC alignment details/`:

| file | holds |
|---|---|
| `Channel alignment record.txt` | what was done and why: the source, the settings, the reference and why, each channel's choices, the crop, the times, the version, the citation |
| `Channel alignment summary.txt` | each channel's shift: the median, its whole pixels, how far the images spread from it, and with Align to integer the leftover. For a series these are frame 1's, with the drift and each channel's move over the frames (*Time series*) |
| `Channel offsets plot.png` | the offsets plot, as shown before anything was written |
| `Channel alignment shifts.csv` | the shift each channel of each image was moved by, in whole pixels or to 0.001 px with Align to decimal, and the leftover sub-pixel offset after it, 0 with Align to decimal. For z stacks, also the slice count and the slice measured, and for time series the frame count. For a time series the shift is frame 1's, and every frame's move is in `Frame drift.csv` |
| `Frame drift.csv` | time series only: per image, channel and frame, the drift, measured on the reference channel against its frame 1 and moving every channel of the frame (to 0.001 px), where it came from, and the move made, the drift and the channel's shift added. For a z stack over time, also the slice the frame was measured on |
| `Channel sampling.csv` | Align to decimal only: per channel resampled in any frame, the reference included when a series' drift moves it, its type as the run set it, what its source file states (pixel calibration, numerical aperture, microscope, wavelengths), the wavelength used, the minimum sampling, a brightfield channel's by the wavelength of its light ÷ (4 × NA), on a confocal too, and the verdict, `not stated` where the file states nothing |
| `Channel alignment log.csv` | every measurement, for a series frame 1's. Each frame's drift and match are in `Frame drift.csv` |
| `Skipped images.csv` | many images: every image skipped when it was opened and why, and every folder the search left out |
| `Excluded mismatched images.csv` | many images: every image the acquisition check excluded, with what excluded it |
| `Mismatched images.csv` | many images: every image that differs from the representative image and was kept, with what it differs on |
| `Result screen.png` | single image: the result screen as it was answered |
| `Written images.txt` | every image the run wrote, by its place in the folder |

A shift moves the channel: +x right, +y down, in the summary, the plot and the shifts alike.

The shifts' `Result` column keeps FluoroMAP's words. `Recommended` there means the channel was moved
by the shift measured, whichever kind of match the operator chose. Whether that kind was
recommended is in the record.

Each aligned image keeps the Info it opened with, unchanged, so it still names its source and holds
its keys. What was done to it is in ImageJ properties of its own, never in the Info:
`SHOC_alignment` (Align to integer, or Align to decimal resampled by Bicubic, not for intensity measurements),
`SHOC_shift_x_px` and `SHOC_shift_y_px` (each channel's shift, in channel order), and
`SHOC_leftover_x_px` and `SHOC_leftover_y_px` (what each shift left after the move, 0 with
Align to decimal, and the word `none` where it is not known, such as for a channel not aligned). A
script that reads them as numbers has to allow for `none`. For a time series these are frame 1's
moves, and `SHOC_frame_drift` names the `Frame drift.csv` that holds every frame's move, as a path
from the run's output folder, `SHOC alignment details/Frame drift.csv`. For many images that is
`Aligned <folder name>/`, not the image's own subfolder.

The search for many images leaves out hidden files and folders, Mac sidecar files, FluoroMAP's own
folders (any whose name starts `_FluoroMAP` or `_Measurement`, `Individual Cells`, and a `Temp`
folder holding `TIFFs`) and this plugin's own output, so a folder holding an experiment and its
aligned copy never aligns the copy again. Each folder left out is named in `Skipped images.csv`.
Hidden files and Mac sidecar files (names starting `._`) are left out without a word: they are
neither named there nor counted among the images found.

A second run asks whether to replace the earlier output or stop. Nothing of the earlier output is
deleted until the new run starts writing, and then only what the earlier run wrote. Anything else
put in the folder is kept. A folder of the output's name that SHOC did not write, with anything in
it, stops the run in words before anything is written: move or rename it, then run again.

### Z stacks

A z stack is aligned whole. Its channels are registered to the reference channel on one slice, and
each channel's shift then moves every slice. The same crop is taken from every slice, and the stack
is written as an ImageJ TIFF hyperstack with its slices, its z step and its Info, and the channel
names and colours Bio-Formats reads from the file. A microscope's own file keeps both, and an
OME-TIFF its names only, its channels written grey. An ImageJ TIFF gives neither, so its channels
are written grey and named Channel 1, Channel 2 and so on.

The corrections window says what the file holds, for example "z stack, 34 slices 0.2 µm
apart". The kind comes from the file: Bio-Formats' sizes for a microscope's own file, the
slice and frame counts for an ImageJ TIFF.

The slice measured is where the channels are sharpest together:
- Every slice of each channel marked to align, and of the reference, is scored by the mean of its
  squared Find Edges, FluoroMAP's per-slice focus score.
- Each channel's scores are divided by its highest, so a bright channel does not outweigh a faint
  one.
- The slice with the highest sum is measured, the lower slice on a tie. A channel left unticked does
  not pull the choice.

That slice goes through the same measurement as a flat image: the structure gate, both kinds of
match, the recommendation, the choice window and, for many images, the outlier review. The result
screen and the record name the slice measured, and the record names the own sharpest slice of each
channel scored, the reference and each channel marked to align. For z stacks,
`Channel alignment shifts.csv` has two more columns, `Slices` and `Slice_Measured`, the second
blank where the image was not assessed. A one-slice stack is a flat image.

A run on many images takes the kind of its representative image. When it is a z stack, an image
with no z slices is skipped and listed, and the other way round. Deterministic offset moves every slice
of a stack by its channel's offset, whether the offsets were calculated on a z stack or a flat image.

What SHOC assumes and does not check:
- **One filter cube setting per channel's stack.** Each channel's slices were taken through one cube
  setting: one channel's whole stack, then the next, or every channel together through one multiband
  cube. A stack that changes cube at every slice gives each slice a seating of its own, which one
  shift per channel cannot correct.
- **Slices in register.** The slices of one channel are in register with each other. SHOC does not
  align slices within a channel.
- **Lateral only.** The shift between channels is along x and y only. A shift along z is not
  measured or corrected.
- **A file is read as it is labelled.** A time series saved as slices reads as a z stack, and a z
  stack saved as frames reads as a time series. The corrections window says what the file holds,
  and Calculate channel offset from beads says it with the images found: either is the chance to
  stop.

Channels that share no structure, and do not fill each other's holes either, give a weak match on
every slice, as on a flat image. Nuclei against a protein spread through the cytoplasm are one such
pair. SHOC shows such a match as doubtful, as for a flat image:
- "two likely shifts" on the result screen for one image;
- "Multiple possible shifts" in the review for many;
- no measurement at all where the structure gate fails.

When too few of the images have one clear shift, SHOC recommends applying neither alignment.

### Time series

A time series is aligned whole. Each plane is moved once, by two shifts added before anything moves:
- **The drift.** Each frame of the reference channel is matched to its frame 1, never to the frame
  before, by the bright match of the same measurement as the channels. A frame's drift is the shift
  that brings it back onto frame 1, and it moves every channel of that frame alike.
- **The channel shift.** In every frame, each channel marked to align is matched to the reference
  channel of that same frame. Frame 1 goes through the same measurement as a flat image: the
  structure gate, both kinds of match, the recommendation, the choice window and, for many images,
  the outlier review. The kind chosen there, bright or gaps, is the kind matched in every frame. The
  other frames are matched once it is chosen: for one image before the result screen, for many as
  each series is aligned. Deterministic offset moves every frame by the offset it is given
  instead. Drift correction alone matches no channel (*Drift correction alone*).

Align to integer moves each plane by its frame's drift rounded to a whole pixel and its channel's
whole-pixel match in that frame, so every value is still one the camera recorded. Align to decimal
resamples each plane once by the two shifts added. The series is cropped by the largest move each
way, the same rectangle on every frame, and written as an ImageJ TIFF hyperstack with its frames,
frame interval and Info, and its channel names and colours as for a z stack.

The corrections window says what the file holds, for example "Time series, 120 frames 3.68 s
apart", the interval in the unit the file states, so a file 10 min apart reads "10 min apart" and
its aligned copy keeps 10 min. Drift correction aligns every frame to frame 1. Channel alignment without it measures and
moves no drift, for a series whose whole-field motion is the result. The channels are still matched
in every frame. `Frame drift.csv` then holds their matches, its drift `Kept` with no value, and the
offsets plot's note says only the channel matches are written.

Calculate channel offset from beads on a time series measures frame 1 only and saves its channel
offsets, as for a flat image.

A match is used when it is clear: it passes the structure gate, it is not at the edge of the search
range, and its candidate margin is at least `ShiftCandidateMargin`. A frame whose match is not clear
takes the nearest clear frame's answer, the earlier on a tie, and is named in the record and in
`Frame drift.csv`. This holds for the drift and for each channel. A channel with no clear frame keeps
frame 1's answer as chosen. A frame is counted as having taken another frame's answer only when its
answer came from another frame, so frame 1 keeping its own is not counted. A drift with no clear frame is not corrected, and the record and
`Frame drift.csv` say so.
The record counts the drift's frames at the edge of the search range and says how to widen the
range: on the channel screen, or as the Search range in Program settings in Deterministic offset,
which has no channel screen. Whatever their share, the end window names the frames that
took another frame's answer when the drift or a channel reached the edge of the search range, and
a channel left unaligned at the edge, with the same advice.

Frame 1 is a frame like the others. A channel that frame 1 leaves unaligned, through too little
structure, a match at the edge of the search range or Do not align, is not aligned in any frame, and
only the drift moves it. When frame 1's own match has two likely shifts, frame 1 takes the nearest
clear frame's answer if the channel is aligned, and the record says so. Such a match is doubtful,
so on the result screen for one image the channel opens on Do not align, and left so it is aligned
in no frame. The screen says what Align would do, for example "If aligned, frame 1 uses frame 2's
(two likely shifts)". When the reference channel's frame 1 has too little structure, one image is
refused and, for many, the series is skipped and listed.

The record, and the result screen for one image, give the drift's largest step between two frames,
the frames it lies between, and its largest total. Both are of the drift as corrected, each frame at
the answer it took, and where either frame of the step took another frame's answer, the record
says so. A stage drifts smoothly, so a step of many pixels between two clear frames is motion that
is not the stage's, such as a frame matched to a wrong place or a field that moves with the sample,
and points to leaving Drift correction unticked. Beside a frame that took another frame's answer, a large step can be the
stage's drift over frames that were not clear, gathered into one step, so on its own it does not
point to leaving Drift correction unticked. The result screen also gives the number of frames and,
for each channel where any did, how many frames took another frame's answer. Its picture as it will be saved is
frame 1, under the crop every frame takes.

The offsets plot and the summary give frame 1's channel shifts, and say so. The summary adds a line
for the drift: corrected or not, its largest total and largest step as corrected, each frame at the
answer it took, and how many frames after frame 1 were clear and how many took another frame's
answer. The reference reads "moved by the
drift" when the drift is corrected. Each channel adds the range of its whole move over the frames,
where it differs from frame 1's, and how many frames took another frame's answer. When more than
half the frames after frame 1 took another frame's answer, for the drift or any channel, the end
message says so, and for one image with Per-image offset so does the plot's warning. For many
images the end message and the record count such series, and the record names them. A series whose
drift is not corrected, for want of a clear frame, took no answer and is counted apart: for one
image the end message, and the plot's warning with Per-image offset, say "The drift was clear on no
frame after frame 1, so it is not corrected", and for many images the end message and the record
count such series and the record names them. A series can be in both. In the record the counts come
before the list of series.

In `Frame drift.csv`, a frame that took another frame's answer gives that frame's match, the frame
it came from, and its own candidate margin, the one that kept its own match from being clear. A
`Match_Candidate_Margin` of 1000 is the cap: the match had no second candidate, or one a thousandth
as strong or weaker.

In a run on many images, the outlier review shows each series by its frame 1. Do not align keeps
that series' channels as they are in every frame, and Exclude leaves the series out.

A run on many images takes the kind of its representative image, as for z stacks. In a run of time
series, a flat image, a z stack or a z stack over time is skipped and listed, and in a run of flat
images or z stacks, a time series or a z stack over time is.

A time series with one channel has no channel to align, so the corrections window greys Channel
alignment and it takes Drift correction alone. Calculate channel offset from beads refuses it in
words.

What SHOC assumes and does not check:
- **The whole field moves as one.** With Drift correction SHOC removes any motion of the whole
  field. For a series whose whole-field motion is the result, such as a sample that flows past the
  objective, leave Drift correction unticked.
- **Moving cells can pull the drift.** Each frame's drift is matched over the whole field. Cells
  moving across much of it can pull a frame's drift away from the stage's, or to a wrong place
  altogether, which is then applied as measured when the match is clear. The channels are matched
  within each frame, and the drift moves every channel of a frame alike, so it does not pull the
  channels apart.
- **The drift stays within the search range.** A frame that has drifted past the search range
  can match a wrong place inside it, and only a match at the very edge, or one that is not clear, is
  caught. Set the range past the largest drift expected.
- **Frame 1 chooses the kind.** Bright or gaps is chosen on frame 1 and matched in every frame, and
  the many-images review sees frame 1 only.
- **Align to integer rounds each frame on its own.** On one filter cube, where a channel's offset
  lies near half a pixel, Align to integer can move one frame a pixel differently from the next.
  Align to decimal, or Calculate channel offset from beads on the series and then Deterministic
  offset, moves every frame alike.
- **A series split one file per frame is aligned as flat images**, each frame on its own, with no
  drift corrected.
- **A one-channel series takes Drift correction alone.**

### Z stacks over time

A z stack over time is aligned whole, as a z stack and a time series together:
- **Each frame on its own sharpest slice.** In every frame the slice measured is where the channels
  are sharpest together in that frame, by the z stack rule above, so the plane measured follows the
  sample through focus. Frame 1's slice is the reference plane, and frame 1 decides the kind of
  match and the review, as for a time series. With Drift correction alone, no channel is aligned,
  so the slice is the reference channel's own sharpest in that frame.
- **The drift and the channels on those slices.** The drift is the reference channel on each
  frame's own slice matched against the reference channel on frame 1's slice, never against the
  frame before. Each frame's channels are matched on that frame's own slice, against the reference
  channel of the same frame, by the kind chosen on frame 1.
- **Every slice of a frame moved alike.** Each frame's moves, its drift and its channel's match
  added, move every slice of that frame along x and y. Nothing moves along z.

The series is cropped by the largest move each way, the same rectangle on every slice of every
frame, and written as an ImageJ TIFF hyperstack with its slices, frames, z step, frame interval and
Info, and its channel names and colours as for a z stack.

The corrections window says what the file holds, for example "z stack over time, 34 slices 0.2 µm
apart in each of 12 frames 30 s apart". The result screen says "Measured in each frame
on its sharpest slice: slice 17 of 34 in frame 1, slices 15 to 19 over the series", and the record
names the slice measured in frame 1, the slices measured over the series, the own sharpest slice in
frame 1 of each channel scored, and with Drift correction that drift along z is not corrected.
`Channel alignment shifts.csv`
has the z stack's `Slices` and `Slice_Measured`, frame 1's, and the time series' `Frames`.
`Frame drift.csv` is written as for a time series, with the slice each frame was measured on in its
last column, `Slice_Measured`.

Drift correction is ticked or not as for a time series. Calculate channel offset from beads measures
frame 1's sharpest slice only and saves its channel offsets. Deterministic offset with Drift
correction measures the drift on each frame's own sharpest slice and adds it to each channel's
offset. Without Drift correction, Deterministic offset measures nothing and moves every slice by
its channel's offset.

A run on many images whose representative image is a z stack over time aligns z stacks over time
only. A flat image, a z stack or a time series is skipped and listed. Each image's slices are picked
on its own frames, and the record says how many series were measured on other slices than their
frame 1's. A z stack over time with one channel takes Drift correction alone, like a one-channel
time series.

What SHOC assumes and does not check, on top of what it assumes for z stacks and time series:
- **Drift along z is not corrected.** Each frame is measured on its own sharpest slice, so a sample
  that drifts through focus is still matched, but no slice is moved along z. The sample sits on
  other slices in later frames, as it did before alignment. The shift between channels along z is
  not measured either.
- **One plane a frame.** A frame is matched on the one slice where the channels are sharpest
  together. Between slices about equally sharp, that slice can change from one frame to the next. A
  frame whose match is not clear takes the nearest clear frame's answer, as for a time series.

### What it does not align

Shifts are one per channel for the whole field: rotation, scaling and shifts that vary across the
field are not corrected. In a run on many images, each file's z and t are read from its header
before it is opened, so a file of another kind is never opened just to be skipped.

### Very dim images

Every camera adds a faint fixed pattern of its own, at the same pixels in every channel. On images
so dim that this pattern outweighs the sample, a match can follow the camera instead of the sample,
and the shift it finds is pulled towards none. SHOC can still call such a match clear: in tests on
bead images made dimmer step by step, it did so once the bead peaks held about 33 electrons or
fewer, far dimmer than beads are usually imaged.

### Memory and disk space

Before an image is opened, its size is checked against the memory ImageJ can use. An image too
large for it is refused in words for one image, with the memory it needs and the memory ImageJ can
use, and skipped, and listed in `Skipped images.csv`, for many. The memory it needs is rounded up
and the memory ImageJ can use is rounded down, so the two never read as the same number. Before anything is written, the aligned images' size is
checked against the free space on the output's drive, with 1 GB kept free past it. Too little
space stops the run in words before anything is written or deleted.

Java keeps ImageJ's memory in regions of one size, 16 MB on a heap of about 24 GB, and holds a plane
larger than half a region in whole regions of its own. So a 2048 x 2048 16-bit plane (8 MB) takes 16
MB there, twice its size, and a 1024 x 1024 plane (2 MB) takes 2 MB. SHOC counts each plane, and each
working copy, as Java holds it, from the region size Java reports.

What an image needs, measured in Fiji on 16-bit images, each plane counted as Java holds it:
- **To open it**, about its size, plus about two planes.
- **To move and save it**, about 1.1 times its size, plus one and a half 32-bit copies of a plane.
- **To measure it**, the slice it measures and the working copies for a pair of channels. For a
  2048 x 2048 plane and the default 100 px search range, the copies come to about 260 MB on a 24 GB
  heap.

SHOC asks for the largest of those that apply, and one region more.

A z stack, a time series and a z stack over time are read from the file a plane at a time and never
held whole. Each plane is read when it is measured or written, and moved and written straight into
the aligned image. So "its size" above is one frame's channels at one slice, and the memory an image
needs does not grow with its slices or frames: a series of 400 frames needed no more than one of 25.
Reading a plane at a time needs one plane more, and measuring such an image about 12 MB more.
Matching a series' frames one after another needs about 53 MB more again for 2048 x 2048 planes on a
24 GB heap. An image whose one frame does not fit is still refused.

An ImageJ ZIP, a `.zip` holding one TIFF as ImageJ saves it, is unpacked into memory once for the
reads SHOC makes of it in a row, so it opens about as fast as the TIFF inside it. While it is held,
it needs the TIFF's size in memory beside what SHOC reads from it, and SHOC holds it only when the
two fit in the memory ImageJ has left. Before it decides they do not, SHOC has Java free the memory
nothing uses and counts again. A flat image's TIFF is let go once the image is open, and a
stack read a plane at a time keeps it while the image is open. SHOC lets it go when it reads another
file. A ZIP whose TIFF does not fit beside what is read from it, or is over 2 GB, is refused in words
before any plane is read, and skipped and listed for many. Read straight from the ZIP, every plane
would unzip it again, which can take hours. The words say to unzip it and choose the TIFF, and to
give ImageJ more memory when that would let it be held. A ZIP whose TIFF could not be held even alone
is found from the ZIP's list of files, before anything is unzipped, and many images lists it without
reading it. A ZIP of more than one file, or of anything but a TIFF, is read straight from the ZIP.

## Licence and citation

GPL-3.0-or-later, as FluoroMAP: see `LICENSE.txt`. The source of the compiled correlation is
`Shared scripts/Correlation.groovy`.

SHOC image alignment is FluoroMAP's channel alignment as a plugin of its own, and the two are
released together. Please cite both papers:

- Irvin JM, Johnson GVW. SHOC: unified correction of deterministic, stochastic, and time-dependent
  misalignment in fluorescence microscopy. Software: https://doi.org/10.5281/zenodo.25756899
- Irvin JM, Johnson GVW. FluoroMAP: a scalable, generalist platform for quantitative fluorescence
  microscopy image analysis. Software: https://doi.org/10.5281/zenodo.25755005

Every record file ends with the same two lines.
