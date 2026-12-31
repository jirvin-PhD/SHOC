//////////////////////////////////////////////////////////////////////////////
// SHOC image alignment - Align single image
// Copyright (C) 2026 University of Rochester
// Licensed under the GNU General Public License v3.0 or later; see LICENSE.txt.
//
// Aligns the channels of one image to one reference channel, the operator
// judging from pictures. Started by SHOC image alignment.js, which passes the
// folder the plugin is installed in as the argument, and the kind of offset in
// the Java system property channel.alignment.offset (ReadOffsetKind):
//   random      the offset is measured on the image: the channels, the
//               measurement, the choice, the result, the offsets plot, then the
//               aligned image
//   calculate   the same measurement, on an image of a reference sample, and
//               its offsets saved for Apply offset. No image is written
//   apply       saved or typed offsets, no measurement
//
// The run, in order:
//   the image          a file chooser, then which series when the file holds
//                      several (ChooseImage), refused before any work when it
//                      cannot be aligned (ReadImage)
//   the channels       one screen: each channel's type, whether to align it,
//                      the reference, suggested by the one-image rule
//                      (ChannelScreen, ChooseReferenceOne), the pixel size when
//                      the file has none
//   the measurement    every aligned channel against the reference: the
//                      structure check, then the correlation's maximum and
//                      minimum (AssessImage, MeasureOffset)
//   the choice         per channel, only when the two kinds of match differ by
//                      more than 1.5 px: regions of the field as acquired, at the
//                      maximum and at the minimum, nothing pre-selected (AskKind)
//   the result         every channel as it will be saved, Align or Do not align
//                      per channel (ResultScreen)
//   the offsets plot   the shift applied to each channel, before anything is
//                      written, Apply offsets or Cancel (ShowOffsets)
//   the output         beside the image, Aligned <its name>/: the aligned image
//                      under its own name, and in SHOC alignment details/ the
//                      record, the summary, the plot, the shifts, the log and a
//                      picture of the result screen (SaveOutputs). Calculate
//                      offset writes Offsets <its name>/ with the offsets file
//                      and the details folder. A second run asks to replace the
//                      first's output or stop
//
// With one image the decisions Align many images takes across fields cannot be
// taken: which channel moves least, which kind of match clusters, which fields
// are outliers. What is left is the image's own evidence (one clear shift or
// two, the search edge, the structure scores, whether the two kinds agree) and
// the pictures.
//
// THE MEASUREMENT IS FLUOROMAP'S, BYTE FOR BYTE: MeasureOffset, StrictExtremum,
// CandidateMarginOf, HighPass, NormalizeVariance, FullFieldCorrelate,
// StructureScore, ChannelNoise, DifferenceNoise and computeTileSize, and their
// twelve constants, are FluoroMAP Setup's text unchanged, here and in Align
// many images.ijm. verify.sh checks it. Do not edit them here.
//
// A HARNESS answers for the operator through the Java system property
// channel.alignment.scripted (ReadScripted), read once and cleared: key=value
// lines. With it no window is shown, and the windows' pictures can be saved.
//////////////////////////////////////////////////////////////////////////////

// ---- the measured constants, FluoroMAP Setup's lines verbatim ----
	var OffsetSearchRange = 100;
	var BackgroundFlattening = 2;
	var ShiftCandidateMargin = 2.0;
	var MARGIN_CAP = 1000;
	var STRUCTURE_SIGMA_SMALL = 3;
	var STRUCTURE_SIGMA_LARGE = 8;
	var BAND_NOISE_GAIN = 0.0057;
	var STRUCTURE_MIN = 5;
	var NOISE_MIN_PAIRS = 1000;
	var NOISE_CROP_PX = 1024;
	var TILE_TARGET_UM = 10;
	var TILE_MIN_PX = 32;
	//Not used by one image (it has no median to be far from), kept so the
	//settings file reads the same in both programs
	var AlignmentOutlierDistance = 5;

// ---- the run ----
	//The plugin's name, in this one place: every window, message, folder and record line takes it
	var PLUGIN_NAME = "SHOC image alignment";
	//The windows' title, from the kind of offset (ReadOffsetKind)
	var ProgramName = "Align single image";
	//random, calculate or apply (ReadOffsetKind)
	var OffsetKind = "random";
	var ProgramVersion = "1.0.0";
	var CaRoot = "";
	var SrcPath = "";
	var SrcSeries = 0;
	var SrcSeriesCount = 1;
	var SrcName = "";
	var SrcBase = "";
	var OutDir = "";
	var DetailsDir = "";
	//1 once the operator chose to replace an earlier run's output, done when the new output is written
	var ReplacePending = 0;
	var AlignedPath = "";
	var ReportPath = "";
	var RecordPath = "";
	var LogPath = "";
	//Channels SaveOutputs moved, for the end window
	var ChannelsMoved = 0;
	//1 for a time series of one channel, its drift corrected and nothing else
	var OneChannelSeries = 0;
	//1 for Drift correction alone: every channel moved by the drift, none aligned (AskCorrections)
	var DriftOnly = 0;
	//Corrections window.js, run with Options sheet.js (LoadCorrectionsWindow)
	var CorrectionsSource = "";
	var SettingsPath = "";
	var SettingsFrom = "";
	//The five Program settings' defaults, the measured constants' values above and AlignmentOutlierDistance's: the reader falls back to them, and the record names a value away from its own
	var SEARCH_RANGE_DEFAULT = 100;
	var HIGH_PASS_DEFAULT = 2;
	var CUTOFF_DEFAULT = 5;
	var MARGIN_DEFAULT = 2;
	var OUTLIER_DEFAULT = 5;
	var StartedAt = "";
	var OptionsSheetSource = "";
	var MainWindowW = 0;
	var MainWindowH = 0;
	var ReportSaved = "";

// ---- the harness's answers (ReadScripted) ----
	var Scripted = 0;
	var ScFile = "";
	var ScSeries = "";
	var ScOutput = "";
	var ScAlign = "";
	var ScTypes = "";
	var ScReference = "";
	var ScPixel = "";
	var ScChoice = "";
	var ScChoiceAt = 0;
	var ScResult = "";
	var ScSave = "";
	var ScPictures = "";
	var ScEarlier = "";
	var ScDrift = "";
	var ScOffset = "";
	var ScPlot = "";
	var ScSource = "";
	var ScOffsets = "";
	var ScOffsetsFolder = "";
	var ScOffsetsReference = "";
	var ScConfig = "";
	var ScSaid = "";
	var ScCorrections = "";

// ---- the image ----
	var ChannelsDetected = 0;
	var ChannelUsed;
	var ChannelNames;
	var BrightfieldChannels = ",";
	var channelPosition;
	var RepWidth = 0;
	var RepHeight = 0;
	var RepCalibrated = 0;
	var RepPixelUm = 0;
	var FallbackPixelUm = 0;
	var TypesChanged = 0;
	var SuggestedReference = 0;
	var ReferenceByOperator = 0;

// ---- the work list of one, so Setup's functions read it as they read many ----
	var PathList;
	var PathName;
	var PathSeries;
	var PathKey;
	var PathRel;
	var PathCount = 0;
	var OpenFailed = 0;
	var OpenError = "";
	/* THE MEMORY AND DISK CHECKS, FluoroMAP Setup's, ported. An image
	 * too large to open ends a program on the line that opens it, with no word
	 * of why, so each image's need is worked out from its header before it is
	 * opened (OpenRefusal), and the images to be written are held against the
	 * free disk before anything is written (DiskRefusal). The share of the free
	 * heap a check counts on, what MemoryFits last read, and the disk kept free
	 * past what is written, as Setup's
	 */
	var MEMORY_SHARE = 0.9;
	var MemoryHave = -1;
	var DISK_SPARE = 1073741824;
	/* WHAT SHOC HOLDS AT ITS PEAK FOR ONE IMAGE (ImageNeedBytes): measured as the smallest heap at which each operation
	 * finished, less what ImageJ held before it, each count of arrays as the
	 * heap holds them (HeapArrayBytes): the image's planes, one plane, one
	 * plane's 32-bit copy, the correlation's three padded arrays. On flat
	 * 16-bit images of 6000 x 6000 planes, 2 and 6 channels:
	 * opening, NEED_OPEN images and NEED_OPEN_PLANES planes. Moving and
	 * saving, NEED_WRITE images and NEED_WRITE_F32 32-bit planes. Measuring,
	 * Single and Many alike, NEED_MEASURE times the slice measured,
	 * NEED_PAIR_F32 32-bit planes and NEED_CORR times the correlation's arrays,
	 * a count the code fixes at 1. On
	 * z stacks, time series and a z stack over time of 2048 x 2048 and 1024 x
	 * 1024 planes, read a plane at a time: the image is one
	 * frame's channels at one slice, with NEED_READ_PLANES planes more in each
	 * need, the reader kept open and its plane. A series' frames are matched
	 * one after another, the drift and each frame's channels, with
	 * NEED_SERIES_CORR times the correlation's arrays and NEED_SERIES_MB
	 * megabytes more, and measuring what is cut from such an image holds
	 * NEED_MEASURE_MB megabytes more (its z stacks). Then
	 * NEED_REGIONS whole regions under G1, which needs
	 * free regions beside those it fills. The slice measured is let go before
	 * writing (UndoLetGo), so writing counts none of it. The counts are the fit
	 * through all 36 cases, at G1 regions of 1 MB and 16 MB, with every need at
	 * or above what was found, and at most 9.1% above it
	 */
	var NEED_OPEN = 1.04;
	var NEED_OPEN_PLANES = 2.3;
	var NEED_WRITE = 1.07;
	var NEED_WRITE_F32 = 1.55;
	var NEED_READ_PLANES = 1;
	var NEED_MEASURE = 1.0;
	var NEED_MEASURE_MB = 12;
	var NEED_PAIR_F32 = 4.25;
	var NEED_CORR = 1;
	var NEED_SERIES_CORR = 0.34;
	var NEED_SERIES_MB = 9.5;
	var NEED_REGIONS = 1;
	/* G1'S REGION SIZE in bytes, read once a run (HeapRegionBytes): -2 until
	 * it is read, 0 when the collector is not G1 or the size does not read
	 */
	var HeapRegion = -2;
	//The header's reading of the image about to be opened (SeriesShape) and its need (OpenRefusal)
	var ShapeW = 0;
	var ShapeH = 0;
	var ShapeC = 0;
	var ShapeZ = 0;
	var ShapeT = 0;
	var ShapeBytes = -1;
	var ShapePlaneBytes = -1;
	var ShapeNeed = -1;
	/* The image SeriesShape read last, which OpenSeries opens a plane at a time
	 * when it is a z stack, a time series or a z stack over time, and whether
	 * the last image OpenSeries opened was opened so
	 */
	var ShapePath = "";
	var ShapeSeries = -1;
	var OpenedFrames = 0;
	//Why OpenIndex left an image unopened, and the stage the skipped images name for it
	var OpenSkip = "";
	var OpenSkipStage = "";
	/* The TIFF's bytes in the ZIP OpenRefusal last refused because its TIFF
	 * is not held, -1 when it refused none so, and what holding it needs
	 */
	var OpenZipBytes = -1;
	var OpenZipNeed = -1;
	//1 when OpenZipNeed counts the TIFF alone, before the image's shape is read (ZipAloneRefusal)
	var OpenZipAlone = 0;
	//The ZIPs Many images listed unread, each between bars, for OpenRefusal
	var ZipAlonePaths = "";
	/* Z STACKS. The kind the run takes: -1 any (Align single image),
	 * 0 flat images only, 1 z stacks only (Align many images, the
	 * representative image's kind, KindRefusal). StackRun 1 when the image or
	 * the representative image is a z stack, its slice count and step in
	 * microns (0 where the file states none), and its read-back line. Per
	 * image, its slices, the slice measured (0 until it is picked), the
	 * channels it was picked over, and per channel its own sharpest slice (0
	 * where not scored). The last stack's scores, channel by channel and slice
	 * by slice (SharpestSlice). The shifts' columns for a z stack, and the
	 * record's words for the rule
	 */
	var KindWanted = -1;
	var StackRun = 0;
	var StackSlices = 0;
	var ZStepUm = 0;
	var KindLine = "";
	var RecSlices;
	var RecSliceAt;
	var RecSliceSet;
	var RecSharpest;
	var SliceScores;
	var RecSliceLo;
	var RecSliceHi;
	var SHIFTS_Z_COLUMNS = ",Slices,Slice_Measured";
	var SLICE_RULE_WORDS = "Sharpness, per slice and channel: the mean of the slice's squared Find Edges, FluoroMAP's per-slice focus score. Each channel's divided by its highest, the slice of the highest sum measured, the lower on a tie";
	/* TIME SERIES. The kind 2 in
	 * KindWanted. SeriesRun 1 when the image or the representative image is a
	 * time series, its frame count, and its frame interval in seconds (0 where
	 * the file states none). KeepSeries 1 while OpenIndex is to keep the series
	 * open beside its frame 1, as "_TSeries", for its frames' matches. DriftKept
	 * 1 when a series' drift is not corrected, Channel alignment alone. Per image, its frames, its matches as DriftPack
	 * writes them ("" until measured) and its crop from each side. For the
	 * series in hand, DriftT frames: per frame t - 1, the drift (the reference
	 * channel's frame t against its frame 1), whole and sub-pixel, how it was
	 * found (MATCH_*) and the frame whose answer it holds. Per channel and frame
	 * at slot c * T + t - 1, the channel's match against the reference channel
	 * of that frame, the same, with its candidate margin. Per channel, its part
	 * (ROLE_*). Then each plane's move (SeriesMoves). The drift pair's buttons,
	 * the shifts' column for a series, the per-frame file and the property that
	 * names it
	 */
	var SeriesRun = 0;
	var SeriesFrames = 0;
	var FrameIntervalS = 0;
	//The interval in the file's own unit, "10 min", "" when not stated
	var FrameStepWords = "";
	var KeepSeries = 0;
	var DriftKept = 0;
	/* Z STACKS OVER TIME. The kind 3 in KindWanted, StackRun
	 * and SeriesRun both 1. For the series in hand (SeriesSlices), the slice
	 * each frame's drift and channels are matched on, its own sharpest, 0 until
	 * picked (FrameSlice), 1 in a series of one slice: FrameSliceAt, frame t at
	 * t - 1, of the image FrameSliceIdx, over the channels FrameSliceSet.
	 * FrameSliceKey says whose they are. Per image, the lowest and highest
	 * slice picked over its frames, 0 until picked (RecSliceLo, RecSliceHi)
	 */
	var FrameSliceAt;
	var FrameSliceIdx = -1;
	var FrameSliceSet = "";
	var FrameSliceKey = "";
	var RecFrames;
	var DriftRow;
	var RecCropL;
	var RecCropR;
	var RecCropT;
	var RecCropB;
	var DriftT = 0;
	var DriftX;
	var DriftY;
	var DriftSubX;
	var DriftSubY;
	var DriftHow;
	var DriftFrom;
	var ChanX;
	var ChanY;
	var ChanSubX;
	var ChanSubY;
	var ChanMargin;
	var ChanHow;
	var ChanFrom;
	var ChanRole;
	var DriftStep = -1;
	var SeriesMoveX;
	var SeriesMoveY;
	/* WHAT THE SERIES WRITTEN TOOK, added up as each is written
	 * (SeriesTally): per channel the lowest and highest of its whole move over
	 * the frames, 1 in TallyVaries when a frame's differs from its frame 1's,
	 * the frames it moved by its own match and those that took another frame's
	 * answer. The drift's frames after frame 1 and those clear, the series not
	 * corrected for want of a clear frame, its largest total and step. The
	 * series that took another frame's answer on more than half their frames
	 * after frame 1 (ShareWarnLines): how many, the first names and the last
	 * one's lines. PlotShareWarn: the plot's, as it was shown. PlaneX, PlaneY:
	 * one plane's move (PlaneMove). The folder an aligned copy's name was
	 * checked against and its files (OutputBase)
	 */
	var TallySeries = 0;
	var TallyLoX;
	var TallyHiX;
	var TallyLoY;
	var TallyHiY;
	var TallySeen;
	var TallyVaries;
	var TallyChanFrames;
	var TallyChanTaken;
	var TallyDriftAfter = 0;
	var TallyDriftClear = 0;
	var TallyDriftNone = 0;
	var TallyDriftTotal = 0;
	var TallyDriftStep = 0;
	var TallyWarnN = 0;
	var TallyWarnNames = "";
	var TallyNoneNames = "";
	var TallyWarnWords = "";
	//A series whose drift or a channel reached the edge of the search range with frames that took another frame's answer, whatever their share: how many, and the last one's lines
	var TallyEdgeN = 0;
	var TallyEdgeWords = "";
	var PlotShareWarn = "";
	var PlaneX = 0;
	var PlaneY = 0;
	var OmeDirSeen = "";
	var OmeDirList;
	var MATCH_GATE = 0;
	var MATCH_CLEAR = 1;
	var MATCH_NONE = 2;
	var MATCH_EDGE = 3;
	var MATCH_TWO = 4;
	var MATCH_KINDS = 5;
	var KINDS_APART_PX = 1.5;
	var ROLE_REFERENCE = 0;
	var ROLE_MATCHED = 1;
	var ROLE_NOT_ALIGNED = 2;
	var ROLE_STORED = 3;
	//Drift correction alone on several channels: the channel screen's line, and its refusal
	var DRIFT_ALL_MOVE = "All channels, including brightfield, move with the reference channel's drift";
	var DRIFT_NO_FLUORESCENCE = "Drift is measured on a fluorescence channel. Set at least one channel to Fluorescence";
	var SHIFTS_T_COLUMNS = ",Frames";
	var FRAME_DRIFT_FILE = "Frame drift.csv";
	var FRAME_DRIFT_HEADER = "Source_Path,Series,Channel,Frame,Drift_X_px,Drift_Y_px,Drift_Source,Match_X_px,Match_Y_px,Match_Candidate_Margin,Match_Source,Shift_X_px,Shift_Y_px,Slice_Measured";
	var PROPERTY_FRAME_DRIFT = "SHOC_frame_drift";
	var Recording = false;

// ---- the alignment, as Setup holds it ----
	var CorrectedChannel;
	var ReferenceChannel = 0;
	var RecDx;
	var RecDy;
	var RecMag;
	var RecPnr;
	var RecScore;
	var RecReason;
	var RecSubX;
	var RecSubY;
	//The shift each channel is moved by when its image is written, and its leftover sub-pixel offset, per slot (FillMoves)
	var MoveX;
	var MoveY;
	var LeftX;
	var LeftY;
	var LeftKnown;
	var RecBx;
	var RecBy;
	var RecBq;
	var RecBm;
	var RecBsx;
	var RecBsy;
	var RecBe;
	var RecGx;
	var RecGy;
	var RecGq;
	var RecGm;
	var RecGsx;
	var RecGsy;
	var RecGe;
	var RecGate;
	var RecExcluded;
	var RecReview;
	var ReviewDone;
	var ChannelOutlier;
	var RecTileX;
	var RecTileY;
	var RecTileSize;
	var RecUsable;
	var RecAssessed;
	var ChannelMode;
	var ChannelAsked;
	var ChannelAnswer;
	var REASON_EXCLUDED = "Excluded at review";
	var REASON_EDGE_KEPT = "At the edge of the search range - not aligned";
	var REASON_UNSHIFTED = "Not aligned at review";
	var REASON_KEPT = "Aligned at review";
	var REF_SAMPLE_FIELDS = 5;
	var REF_MOVE_TOLERANCE = 0.25;
	var RefSampled = 0;
	var RefPairQ;
	var RefOk;
	var RefBm;
	var RefGm;
	var RefBx;
	var RefBy;
	var RefGx;
	var RefGy;
	var AlignTicked;
	var ReferenceWhy = "";
	//The same reason short, for the channel screen
	var ReferenceShort = "";
	var ReferenceAside = "";
	var CHOICE_MIN_PX = 240;
	var CHOICE_MAX_PX = 600;
	var ALIGNMENT_CHOICE_REL = "Shared scripts/Alignment choice.js";
	var AlignmentChoiceSource = "";
	var CropX = 0;
	var CropY = 0;
	//1 when a channel moves by part of a pixel, so the crop takes the Bicubic edge band too
	var CropEdge = 0;
	var VisIndex = 0;

// ---- MeasureOffset's outputs ----
	var offsetX = 0;
	var offsetY = 0;
	var offsetMag = 0;
	var pnr = 0;
	var offsetSubX = 0;
	var offsetSubY = 0;
	var offsetAtEdge = false;
	var gapX = 0;
	var gapY = 0;
	var gapDepth = 0;
	var gapSubX = 0;
	var gapSubY = 0;
	var gapAtEdge = false;
	var offsetMargin = 0;
	var gapMargin = 0;

// ---- the regions the pictures show, per channel (RegionCentres) ----
	var REGION_MAX = 5;
	var RegX;
	var RegY;
	var RegN;
	var RegSide = 0;
	var TileRefMin = 0;
	var TileRefMax = 0;
	var TileTgtMin = 0;
	var TileTgtMax = 0;

// ---- the windows' words ----
	var ROW_ACQUIRED = "As acquired";
	var ROW_BRIGHT = "Maximum correlation (structure matches structure)";
	var ROW_GAPS = "Minimum correlation (structure fills gaps)";
	var BTN_CHOOSE = "Apply alignment";
	var BTN_NEITHER = "Apply neither alignment";
	var BTN_FLICKER = "Flicker";
	//The result screen leads on to the offsets plot, where the image is saved or not
	var BTN_SAVE = "Continue";
	var BTN_CANCEL = "Cancel";
	var CAPTION_MULTIPLE = "Two likely shifts";
	var CAPTION_KINDS = "Both matches clear, but they disagree";
	var CAPTION_EDGE = "At the search edge, not applied";
	var MARK_ALIGN = "Align";
	var MARK_NOT_ALIGN = "Do not align";
	var REASON_ALIGNED = "Aligned";
	var REASON_NOT_ALIGNED = "Not aligned by the operator";

// ---- the output's names: beside the source, never in it ----
	//The clone of the experiment folder, and Calculate offset's folder, each before the folder's name
	var CLONE_PREFIX = "Aligned ";
	var OFFSETS_PREFIX = "Offsets ";
	//Inside either, everything the program says about the run: the first word of the name, then "alignment details"
	var DETAILS_FOLDER = substring(PLUGIN_NAME, 0, indexOf(PLUGIN_NAME + " ", " ")) + " alignment details";
	var RECORD_FILE = "Channel alignment record.txt";
	var SUMMARY_FILE = "Channel alignment summary.txt";
	var SHIFTS_FILE = "Channel alignment shifts.csv";
	var SHIFTS_HEADER = "Source_Path,Series,Source_Modified,Channel,Shift_X_px,Shift_Y_px,Leftover_X_px,Leftover_Y_px,Result";
	var LOG_FILE = "Channel alignment log.csv";
	var SKIPPED_FILE = "Skipped images.csv";
	//The skipped images while the run measures, named Skipped images.csv once Apply offsets is pressed
	var SKIPPED_WORK = "Skipped images so far.csv";
	var SkippedName = "Skipped images so far.csv";
	var JOURNAL_FILE = "Channel alignment progress.txt";
	var PLOT_FILE = "Channel offsets plot.png";
	//Calculate offset's offsets, one row per channel, the file Apply offset reads
	var OFFSETS_FILE = "Channel offsets.csv";
	//Align single image's picture of its result screen
	var REPORT_FILE = "Result screen.png";
	var OFFSETS_WINDOWS_REL = "Shared scripts/Offsets windows.js";
	//The corrections window, and its picture in a harness's pictures folder
	var CORRECTIONS_REL = "Shared scripts/Corrections window.js";
	var CORRECTIONS_PICTURE = "Corrections window.png";
	//The window of one button that chooses the image, its line, and Calculate's
	var BTN_CHOOSE_IMAGE = "Choose image";
	var CHOOSE_IMAGE_TEXT = "Select one image to align";
	var CHOOSE_BEADS_TEXT = "Select one reference image, such as beads";
	//The reader the Sampling calculator uses, for the sampling verdict in the details of a Sub-pixel run
	var IMAGE_METADATA_REL = "Shared scripts/Image metadata.js";
	var ImageMetadataSource = "";
	var ImageMetadataRules = "";
	var ImageMetadataWhy = "";
	var SAMPLING_FILE = "Channel sampling.csv";
	//The acquisition check's lists (many images only), named so an earlier run's are replaced
	var AGREEMENT_EXCLUDED_FILE = "Excluded mismatched images.csv";
	var AGREEMENT_KEPT_FILE = "Mismatched images.csv";
	var SamplingFine = 0;
	var SamplingCoarse = 0;
	var SamplingUnstated = 0;
	var SamplingImages = 0;
	var SamplingUnread = "";
	//The offsets plot's drawing, the one place its look is set, loaded with the windows
	var OFFSETS_PLOT_REL = "Shared scripts/Offsets plot.js";
	//The images a run wrote, by their place in the output: what a later run that replaces it deletes
	var WRITTEN_FILE = "Written images.txt";
	//Where Apply offset's offsets came from: typed, folder or last (AskOffsetsSource)
	var TransSource = "";
	//The points of the run that calculated Apply offset's offsets, from its log (ReferenceRunPoints)
	var RunXs;
	var RunYs;
	var RunN;
	var RunMx;
	var RunMy;
	var RunImages = 0;
	var RunLog = "";
	//1 once Calculate offset's offsets file is written (WriteOffsetsFile)
	var OffsetsWritten = 0;
	//The search range as a harness gives it, and how the record says it was set
	var ScRange = "";
	//Align to integer or Align to decimal: whole or subpixel, the first window's third choice (ReadSampling). Sampling is what
	//the run does with it: Calculate offset writes no image, so it moves nothing either way
	var Sampling = "whole";
	var SamplingChosen = "whole";
	var ScSampling = "";
	//Sub-pixel's interpolation
	var SUBPIXEL_INTERPOLATION = "Bicubic";
	//What SHOC did, in ImageJ properties of each image it writes, never in its Info
	var PROPERTY_ALIGNMENT = "SHOC_alignment";
	var PROPERTY_SHIFT_X = "SHOC_shift_x_px";
	var PROPERTY_SHIFT_Y = "SHOC_shift_y_px";
	var PROPERTY_LEFTOVER_X = "SHOC_leftover_x_px";
	var PROPERTY_LEFTOVER_Y = "SHOC_leftover_y_px";
	var RangeWords = "";
	var RANGE_INFO = "Larger is slower and can find false matches";
	//The channel screen's search range as typed, kept while the screen is shown again
	var RangeTyped = "";
	var OffsetsWindowsSource = "";
	//The offsets plot's numbers per channel (SummarizeShifts)
	var SumN;
	var SumSx;
	var SumSy;
	var SumX;
	var SumY;
	var SumSpread;
	//Each channel's leftover sub-pixel offset, the median over the images it moved on (SummarizeShifts)
	var SumLx;
	var SumLy;
	//Apply offset's offsets, one per channel, and where they came from (AskOffsetsSource)
	var TransX;
	var TransY;
	//Apply offset's sub-pixel offsets, where its source states them, 1 in TransSubKnown (AskOffsetsSource)
	var TransSubX;
	var TransSubY;
	var TransSubKnown;
	var TransRef = 0;
	var TransFrom = "";
	var TransFolder = "";
	//The last calculated offsets, from the config (ReadLastOffsets)
	var LoHas = 0;
	var LoFrom = "";
	var LoWhen = "";
	var LoNames;
	var LoRef = 0;
	var LoX;
	var LoY;
	//The last calculated offsets' sub-pixel medians, as text, "none" for a channel with none (ReadLastOffsets)
	var LoSubX;
	var LoSubY;
	var LastOffsetsSaved = "";
	//Calculate offset's offset per channel and its role (SavedOffsets)
	var SaveX;
	var SaveY;
	var SaveRole;
	//The offsets plot saved: OK, or why not (SavePlot)
	var PlotSaved = "";
	//What the refusals call the image the offsets are checked against, and what the plot and summary are of
	var ImageWords = "the image";
	var SourceWords = "";
	//The plain warning Calculate offset and Apply offset give
	var WARN_SAME = "Use only on images with the same filter cubes, objective, wavelengths and channel order";
	var REASON_OFFSET = "Offset applied";
	var REASON_NO_OFFSET = "No offset";
	var LOG_HEADER = "Image,Channel,Shift_X_px,Shift_Y_px,Shift_Size_px,Strength,Structure_Score,Structure_Minimum,Result,Subpixel_X_px,Subpixel_Y_px,Match,Maximum_X_px,Maximum_Y_px,Maximum_Strength,Maximum_Candidate_Margin,Maximum_Subpixel_X_px,Maximum_Subpixel_Y_px,Minimum_X_px,Minimum_Y_px,Minimum_Depth,Minimum_Candidate_Margin,Minimum_Subpixel_X_px,Minimum_Subpixel_Y_px,Tile_X_px,Tile_Y_px";
	//Both papers: the plugin's, and FluoroMAP's, whose alignment it is. The DOIs are the software's
	var CITATION = "Irvin JM, Johnson GVW. SHOC: unified correction of deterministic, stochastic, and time-dependent misalignment in fluorescence microscopy. Software: https://doi.org/10.5281/zenodo.25756899"
		+ "\n  Irvin JM, Johnson GVW. FluoroMAP: a scalable, generalist platform for quantitative fluorescence microscopy image analysis. Software: https://doi.org/10.5281/zenodo.25755005";
	//No image of the operator's open: 1 once the run found none open at its start, so every image open after is SHOC's own and close("*") closes only those
	var OnlyOwnImages = 0;
	//The open images RefuseIfImagesOpen names before a count of the rest, and its words after them, the launcher's own (OpenImagesWords)
	var OPEN_TITLES_SHOWN = 5;
	var OPEN_IMAGES_WORDS = PLUGIN_NAME + " closes open images without saving them.\nSave and close your images, then run " + PLUGIN_NAME + " again.";

CaRoot = ProgramRoot();
ReadScripted();
ReadOffsetKind();
ReadSampling();
ProgramName = "" + KindWords() + ", single image";
if (OffsetKind == "align") ProgramName = PLUGIN_NAME;
SingleMain();

/////////////////////////////// the run //////////////////////////////////////

function SingleMain() {
	//No run while an image is open, before anything is read, asked or opened
	RefuseIfImagesOpen();
	//A ZIP's TIFF a run before left held on this thread, let go before anything is read, and no need a run before left counted beside a TIFF held, at the memory check's share
	ZipLetGo();
	ZipNeedIs(0);
	StartedAt = TimeStamp();
	ReadSettings();
	//The windows and the correlation are loaded before any work, so a broken
	//install stops the run before the operator has answered anything
	LoadOptionsSheet();
	LoadCorrectionsWindow();
	LoadOffsetsWindows();
	LoadImageMetadata();
	//Whatever the corrections window answers, which the launcher does not know
	LoadAlignmentChoice();
	CorrelationLoad();
	ChooseImage();
	//Channel alignment and Drift correction, from the image's header
	AskCorrections();
	setBatchMode(true);
	ReadImage();
	NameOutputs();
	AllocateRecommendations();
	AllocateSlices();
	AllocateSeries();
	EarlierOutput();
	if (OffsetKind == "apply") {
		AskOffsetsSource();
		FillTranslation();
		//The offsets about to be applied, and the run that calculated them, before anything is written
		ReferenceRunPoints();
		if (ShowOffsets() < 1) CancelRun();
		StartWriting();
		SaveOutputs();
		EndWindow();
		return;
	}
	ChannelAnswer = newArray(ChannelsDetected);
	ChannelAsked = newArray(ChannelsDetected);
	//A time series of one channel has no channel to choose or align: its drift alone
	if (OneChannelSeries == 1) {
		OneChannelSettings();
	} else {
		//Drift correction alone has it in its drift form: no channel matched, every channel moved by the drift
		ChannelScreen();
	}
	MeasureImage();
	ChooseKinds();
	//A time series: every other frame's channels matched with the kind chosen, before the result screen
	if (SeriesRun == 1) {
		if (OffsetKind == "random" && OneChannelSeries == 0 && DriftOnly == 0) MatchFrames();
	}
	if (OneChannelSeries == 1 || DriftOnly == 1) {
		FillChosen(0);
		ComputeCrop();
		FillMoves();
	} else {
		ResultScreen();
	}
	//Every shift known and every choice made: the plot, before anything is written.
	//Closed is Cancel here: one image is measured again in moments
	if (ShowOffsets() < 1) CancelRun();
	StartWriting();
	SaveOutputs();
	EndWindow();
}

//Writing begins: an earlier run's output goes now, if the operator chose to replace it
function StartWriting() {
	//The image about to be saved against the free disk, before anything is written or deleted
	swBytes = 0;
	if (OffsetKind != "calculate") {
		SeriesShape(SrcPath, SrcSeries);
		swBytes = ShapeBytes;
	}
	swWhy = DiskRefusal(swBytes, "the aligned image");
	if (swWhy != "") Refuse(swWhy + "\n \nFree some space on that drive, then run " + KindWords() + " again. Nothing was written.");
	MakeFolders(DetailsDir);
	RemoveEarlier();
}

//Cancel at the offsets plot: nothing is written, and the result screen's picture goes
function CancelRun() {
	ZipLetGo();
	close("*");
	DeleteIfExists(ReportPath);
	Said("Cancelled at the offsets plot. Nothing was written");
	exit();
}

function ProgramRoot() {
	prRoot = getArgument();
	if (prRoot == "") exit("Start " + PLUGIN_NAME + " from the Plugins menu.");
	prRoot = replace(prRoot, "\\\\", "/");
	if (!endsWith(prRoot, "/")) prRoot = prRoot + "/";
	return prRoot;
}

/* The harness's answers, from the Java system property
 * channel.alignment.scripted: key=value lines, read once and cleared. Keys:
 * file, series (from 1), output (the folder written instead of the image's
 * own), types (F or B per channel), align (1 or 0 per channel), reference (a
 * channel number; blank takes the suggestion), pixel (um, for an uncalibrated
 * file), choice (per channel asked, in channel order: bright, gaps or none),
 * result (per channel on the result screen: align, not or preset), save (save
 * or cancel), pictures (a folder the choice and result windows are saved in as
 * pictures, to look at a harness run's windows, and the offsets plot with its
 * numbers). Also: earlier (replace or stop), offset (random,
 * calculate or apply), plot (accept or cancel at the offsets plot), source
 * (typed, folder or last, for Apply offset), offsets (typed offsets, x,y per
 * channel joined by ;), offsetsreference (the typed offsets' reference),
 * offsetsfolder (a saved offsets folder), config (a folder holding the config in
 * place of ImageJ's preferences folder, else a harness neither reads nor writes
 * one), said (a file every refusal and end window's words are added to,
 * since a headless exit shows nothing), range (the search range, px, in
 * place of the channel screen's) and drift (correct or keep, once the drift
 * pair's answer for a time series). plot= also takes closed.
 * corrections (channels, drift or both, the corrections window's ticks, ScriptedCorrections), offset= then align or
 * random for Per-image offset and apply for Deterministic offset. Without
 * corrections=, offset= and drift= answer alone.
 */
function ReadScripted() {
	rsText = call("java.lang.System.getProperty", "channel.alignment.scripted", "");
	if (rsText == "") return;
	rsOld = call("java.lang.System.clearProperty", "channel.alignment.scripted");
	Scripted = 1;
	rsLines = split(rsText, "\n");
	ScFile = GetStoredParameter(rsLines, "file");
	ScSeries = GetStoredParameter(rsLines, "series");
	ScOutput = GetStoredParameter(rsLines, "output");
	ScTypes = GetStoredParameter(rsLines, "types");
	ScAlign = GetStoredParameter(rsLines, "align");
	ScReference = GetStoredParameter(rsLines, "reference");
	ScPixel = GetStoredParameter(rsLines, "pixel");
	ScChoice = GetStoredParameter(rsLines, "choice");
	ScResult = GetStoredParameter(rsLines, "result");
	ScSave = GetStoredParameter(rsLines, "save");
	ScPictures = GetStoredParameter(rsLines, "pictures");
	ScRange = GetStoredParameter(rsLines, "range");
	ScSampling = GetStoredParameter(rsLines, "sampling");
	ScEarlier = GetStoredParameter(rsLines, "earlier");
	ScDrift = GetStoredParameter(rsLines, "drift");
	ScOffset = GetStoredParameter(rsLines, "offset");
	ScPlot = GetStoredParameter(rsLines, "plot");
	ScSource = GetStoredParameter(rsLines, "source");
	ScOffsets = GetStoredParameter(rsLines, "offsets");
	ScOffsetsFolder = GetStoredParameter(rsLines, "offsetsfolder");
	ScOffsetsReference = GetStoredParameter(rsLines, "offsetsreference");
	ScConfig = GetStoredParameter(rsLines, "config");
	ScSaid = GetStoredParameter(rsLines, "said");
	ScCorrections = GetStoredParameter(rsLines, "corrections");
	if (ScConfig != "") ScConfig = SlashFolder(ScConfig);
	if (ScSaid != "") ScSaid = replace(ScSaid, "\\\\", "/");
	if (ScOffsetsFolder != "") ScOffsetsFolder = SlashFolder(ScOffsetsFolder);
	if (ScFile != "") ScFile = replace(ScFile, "\\\\", "/");
	if (ScOutput != "") ScOutput = SlashFolder(ScOutput);
	if (ScPictures != "") ScPictures = SlashFolder(ScPictures);
	if (ScPictures != "") MakeFolders(ScPictures);
}

function SlashFolder(sfPath) {
	sfOut = replace(sfPath, "\\\\", "/");
	if (!endsWith(sfOut, "/")) sfOut = sfOut + "/";
	return sfOut;
}
/* THE SETTINGS, from the plugin's own small file in ImageJ's
 * preferences folder (SHOC image alignment.txt), never FluoroMAP's config, so
 * the two never write each other's keys. The operator sets them in Program
 * settings, on the first window (Shared scripts/Program settings.js), which
 * reads and writes this file: the search range, the high-pass filter, the
 * structure score cutoff (STRUCTURE_MIN), the candidate margin and the outlier
 * distance. They are assigned here over the measured constants, whose text
 * never changes. Each value is taken only by the window's own rule
 * (SettingRefusal) and is its default when absent or refused, so the programs
 * use what the window would let be saved: a NaN search range would make every
 * shift (0,0), silently. Written with the defaults when there is none, so an
 * operator can find it. A file that names none of the five, such as a
 * harness's config holding only the last calculated offsets, is the defaults.
 * A harness reads the file in its config folder (config=), has the defaults
 * without one, and writes none.
 */
function ReadSettings() {
	SettingsFrom = "the defaults";
	if (Scripted == 1) {
		if (ScConfig == "") return;
		SettingsPath = ScConfig + PLUGIN_NAME + ".txt";
	} else {
		rsDir = getDirectory("preferences");
		if (rsDir == "") return;
		SettingsPath = replace(rsDir, "\\\\", "/") + PLUGIN_NAME + ".txt";
		if (!File.exists(SettingsPath)) {
			if (File.isDirectory(rsDir)) {
				rsOut = "# " + PLUGIN_NAME + " settings. Delete this file to return to the defaults.\n";
				rsOut = rsOut + "OffsetSearchRange=100\nBackgroundFlattening=2\nShiftCandidateMargin=2\nAlignmentOutlierDistance=5\nSTRUCTURE_MIN=5\n";
				File.saveString(rsOut, SettingsPath);
			}
			return;
		}
	}
	if (!File.exists(SettingsPath)) return;
	rsLines = split(File.openAsString(SettingsPath), "\n");
	rsKeys = newArray("OffsetSearchRange", "BackgroundFlattening", "ShiftCandidateMargin", "AlignmentOutlierDistance", "STRUCTURE_MIN");
	rsNamed = 0;
	for (rs = 0; rs < rsLines.length; rs++) {
		for (rk = 0; rk < rsKeys.length; rk++) {
			if (startsWith(rsLines[rs], rsKeys[rk] + "=")) rsNamed++;
		}
	}
	if (rsNamed == 0) return;
	SettingsFrom = SettingsPath;
	OffsetSearchRange = SettingValue(rsLines, "OffsetSearchRange", SEARCH_RANGE_DEFAULT);
	BackgroundFlattening = SettingValue(rsLines, "BackgroundFlattening", HIGH_PASS_DEFAULT);
	ShiftCandidateMargin = SettingValue(rsLines, "ShiftCandidateMargin", MARGIN_DEFAULT);
	AlignmentOutlierDistance = SettingValue(rsLines, "AlignmentOutlierDistance", OUTLIER_DEFAULT);
	STRUCTURE_MIN = SettingValue(rsLines, "STRUCTURE_MIN", CUTOFF_DEFAULT);
}

//A setting's value from the file's lines: the number its key holds when the window's rule takes it, else svDefault
function SettingValue(svLines, svKey, svDefault) {
	svText = GetStoredParameter(svLines, svKey);
	svWhy = SettingRefusal(svKey, svText);
	if (svWhy != "") return svDefault;
	svTrim = String.trim(svText);
	svV = parseFloat(svTrim);
	//-0, which the rules take, held as 0
	if (svV == 0) svV = 0;
	return svV;
}

/* Why Program settings refuses srText for the setting srKey, the settings
 * file's key, in the window's words (Program settings.js, refusal), or "" when
 * it is taken. The reader takes a value only by this rule. The search
 * range's is the channel screen's (SearchRangeRefusal). Every other value is a
 * number, digits with a decimal point or none after a minus sign or none, and
 * each has its own least value
 */
function SettingRefusal(srKey, srText) {
	srT = String.trim("" + srText);
	if (srKey == "OffsetSearchRange") {
		srOut = SearchRangeRefusal(srT);
		return srOut;
	}
	srNumber = matches(srT, "-?([0-9]+([.][0-9]*)?|[.][0-9]+)");
	srV = 0;
	if (srNumber) srV = parseFloat(srT);
	if (srKey == "BackgroundFlattening") {
		if (!srNumber) return "Enter the high-pass filter in pixels, such as 2";
		if (srV < 0.1) return "The high-pass filter must be 0.1 px or more";
		return "";
	}
	if (srKey == "STRUCTURE_MIN") {
		if (!srNumber) return "Enter the structure score cutoff as a number, such as 5";
		if (srV < 0) return "The structure score cutoff must be 0 or more";
		return "";
	}
	if (srKey == "ShiftCandidateMargin") {
		if (!srNumber) return "Enter the candidate margin as a number, such as 2";
		if (srV < 1) return "The candidate margin must be 1 or more";
		return "";
	}
	if (srKey == "AlignmentOutlierDistance") {
		if (!srNumber) return "Enter the outlier distance in pixels, such as 5";
		if (srV <= 0) return "The outlier distance must be more than 0 px";
		return "";
	}
	srOut = "Not a setting: " + srKey;
	return srOut;
}

//A setting's value as Program settings shows it: to 6 decimals, without the zeros that end them, and 0 never written -0
function SettingNumber(snV) {
	if (snV == 0) return "0";
	snOut = d2s(snV, 6);
	if (indexOf(snOut, ".") >= 0) {
		while (endsWith(snOut, "0")) snOut = substring(snOut, 0, lengthOf(snOut) - 1);
		if (endsWith(snOut, ".")) snOut = substring(snOut, 0, lengthOf(snOut) - 1);
	}
	return snOut;
}

//A setting's line in the record: its name in Program settings, its value, its unit, slNote (how a search range was set), and its default when it is away from it
function SettingLine(slName, slValue, slUnit, slDefault, slNote) {
	slV = SettingNumber(slValue);
	slOut = "  " + slName + ": " + slV + slUnit + slNote;
	if (slValue != slDefault) {
		slD = SettingNumber(slDefault);
		slOut = slOut + " (default " + slD + slUnit + ")";
	}
	slOut = slOut + "\n";
	return slOut;
}

////////////////////////////////// the image ////////////////////////////////////

/* The file, from a window of one button, Choose image, and ImageJ's own
 * chooser, and which of its images when it holds several. A chooser
 * closed shows the window again. The window closed ends the program and
 * writes nothing.
 */
function ChooseImage() {
	ciText = CHOOSE_IMAGE_TEXT;
	if (OffsetKind == "calculate") ciText = CHOOSE_BEADS_TEXT;
	if (Scripted == 1) {
		SrcPath = ScFile;
		if (SrcPath == "") Refuse("HARNESS: no file given");
		if (ScPictures != "") OneButtonPicture(BTN_CHOOSE_IMAGE, ciText, "", "", "Choose image window.png");
	} else {
		SrcPath = "";
		while (SrcPath == "") {
			OneButtonWindow(BTN_CHOOSE_IMAGE, ciText, "", "");
			ciGot = ChooseFileWindow("Choose the image to align", "");
			if (startsWith(ciGot, "ERROR|")) Refuse("The file chooser could not be shown:\n" + ciGot);
			if (startsWith(ciGot, "OK|")) SrcPath = substring(ciGot, 3);
		}
	}
	if (!File.exists(SrcPath)) Refuse("The image was not found:\n" + SrcPath);
	//A ZIP whose TIFF could not be held even alone is refused before it is read
	ciZip = ZipAloneRefusal(SrcPath);
	if (ciZip != "") Refuse(TooLargeWords("The image", File.getName(SrcPath)));
	SrcSeries = 0;
	SrcSeriesCount = SeriesCount(SrcPath);
	if (SrcSeriesCount > 1) AskSeries();
	SrcName = File.getName(SrcPath);
	//Less its extension, an OME-TIFF's ".ome" too
	SrcBase = OutputBase(SrcName, File.getDirectory(SrcPath));
	if (SrcSeriesCount > 1) {
		SrcName = SrcName + " [series " + d2s(SrcSeries + 1, 0) + "]";
		SrcBase = SrcBase + " series " + d2s(SrcSeries + 1, 0);
	}
}

/* A WINDOW OF ONE BUTTON, in
 * FluoroMAP's ExperimentAtStart format: the button obLabel with its line obText
 * under it, obNote over it ("" for none) and the red line obRefuse when what
 * was chosen through it last was refused ("" for none). Returns once the
 * button is pressed. The window closed ends the program and writes nothing
 */
function OneButtonWindow(obLabel, obText, obNote, obRefuse) {
	obSpec = "{title: " + JsQuote(ProgramName) + ", note: " + JsQuote(obNote) + ", refuse: " + JsQuote(obRefuse);
	obSpec = obSpec + ", choices: [{label: " + JsQuote(obLabel) + ", note: " + JsQuote(obText) + "}], scripted: ''}";
	obAnswer = SheetCall("'' + OptionsSheet.choice(" + obSpec + ");");
	if (obAnswer == "HEADLESS") Refuse(PLUGIN_NAME + " needs a screen for its windows.");
	if (obAnswer == "CLOSED") EndQuietly();
	if (obAnswer != "button=" + obLabel) EndQuietly();
}

/* The harness's picture of a window of one button, as OneButtonWindow shows
 * it before the corrections window titles the run: SHOC image alignment's
 * own title, Calculate offset's for Calculate. Into ScPictures as obpFile
 */
function OneButtonPicture(obpLabel, obpText, obpNote, obpRefuse, obpFile) {
	obpTitle = PLUGIN_NAME;
	if (OffsetKind == "calculate") obpTitle = ProgramName;
	obpSpec = "{title: " + JsQuote(obpTitle) + ", note: " + JsQuote(obpNote) + ", refuse: " + JsQuote(obpRefuse);
	obpSpec = obpSpec + ", choices: [{label: " + JsQuote(obpLabel) + ", note: " + JsQuote(obpText) + "}], scripted: ''}";
	obpOut = SheetCall("'' + OptionsSheet.choicePicture(" + obpSpec + ", " + JsQuote(ScPictures + obpFile) + ");");
	if (obpOut != "OK") Refuse("HARNESS: the picture of the " + obpLabel + " window was not drawn: " + obpOut);
}

/* The corrections window for the image chosen, named by its file (and
 * series), and the windows' title from what it chose
 */
function AskCorrections() {
	AskCorrectionsOf(SrcPath, SrcSeries, SrcName);
	ProgramName = "" + KindWords() + ", single image";
}

/* A file holding several images (a multi-position acquisition): which one,
 * named as the file names them, with its size and channel count
 */
function AskSeries() {
	if (Scripted == 1) {
		asV = parseInt(ScSeries);
		if (isNaN(asV)) asV = 1;
		if (asV < 1 || asV > SrcSeriesCount) Refuse("HARNESS: series " + ScSeries + " of " + d2s(SrcSeriesCount, 0));
		SrcSeries = asV - 1;
		return;
	}
	asText = SeriesList(SrcPath);
	asItems = newArray(SrcSeriesCount);
	for (as = 0; as < SrcSeriesCount; as++) asItems[as] = "Image " + d2s(as + 1, 0);
	if (startsWith(asText, "OK|")) {
		asParts = split(substring(asText, 3), "|");
		for (as = 0; as < asParts.length; as++) {
			if (as >= SrcSeriesCount) continue;
			asItems[as] = "Image " + d2s(as + 1, 0) + ": " + asParts[as];
		}
	}
	Dialog.create(ProgramName);
	Dialog.addMessage("This file holds " + d2s(SrcSeriesCount, 0) + " images. Choose the one to align", 13);
	Dialog.addChoice("Image", asItems, asItems[0]);
	Dialog.show();
	asGot = Dialog.getChoice();
	SrcSeries = 0;
	for (as = 0; as < SrcSeriesCount; as++) {
		if (asItems[as] == asGot) SrcSeries = as;
	}
}

/* Each series of a file as "<its name>, <w> x <h>, <c> channels", joined by
 * "|", after "OK|"; "ERROR|..." when the metadata does not read
 */
function SeriesList(slPath) {
	slOld = call("java.lang.System.setProperty", "channel.alignment.meta.path", slPath);
	slCode = "" + ZipOnceCode() + "var r = '';\n"
		+ "var zo = zipOnce(Packages.java.lang.System.getProperty('channel.alignment.meta.path'));\n"
		+ "try {\n"
		+ "  var rd = new Packages.loci.formats.ImageReader();\n"
		+ "  var meta = Packages.loci.formats.MetadataTools.createOMEXMLMetadata();\n"
		+ "  rd.setMetadataStore(meta);\n"
		+ "  rd.setGroupFiles(false);\n"
		+ "  try {\n"
		+ "  rd.setId(zo.id);\n"
		+ "  var parts = [];\n"
		+ "  for (var s = 0; s < rd.getSeriesCount(); s++) {\n"
		+ "    rd.setSeries(s);\n"
		+ "    var nm = null;\n"
		+ "    try { nm = meta.getImageName(s); } catch (e1) {}\n"
		+ "    var name = (nm == null) ? '' : String(nm).replace(/[|\\t\\r\\n]/g, ' ');\n"
		+ "    var size = rd.getSizeX() + ' x ' + rd.getSizeY() + ', ' + rd.getSizeC() + ' channels';\n"
		+ "    if (rd.getSizeZ() > 1) size = size + ', ' + rd.getSizeZ() + ' z slices';\n"
		+ "    if (rd.getSizeT() > 1) size = size + ', ' + rd.getSizeT() + ' time points';\n"
		+ "    parts.push(name == '' ? size : name + ', ' + size);\n"
		+ "  }\n"
		+ "  } finally { rd.close(); }\n"
		+ "  r = 'OK|' + parts.join('|');\n"
		+ "} catch (e) { zo.failed = true; r = 'ERROR|' + e; } finally { zipDone(zo); }\n"
		+ "r;";
	slOut = eval("script", slCode);
	return slOut;
}

/* REFUSED BEFORE ANY WORK, each in words saying what to do: a file that does
 * not open or an image too large for the memory ImageJ can use, read
 * from its header before it is opened,
 * more than seven channels, fewer
 * than two but for a time series in Per-image offset, a short side not
 * over twice the search range, fewer than two
 * fluorescence channels. Sets the channel count, names and types, and the
 * work list of one that Setup's functions read.
 */
function ReadImage() {
	//Apply offset measures nothing, so the search range does not limit it
	riMeasures = 1;
	if (OffsetKind == "apply") riMeasures = 0;
	//An image too large is refused unopened. Every kind is aligned: z stacks, time series and z stacks over time
	riSkip = OpenRefusal(SrcPath, SrcSeries, riMeasures);
	if (riSkip != "") Refuse(TooLargeWords("The image", SrcName));
	riOut = OpenSeries(SrcPath, SrcSeries);
	if (riOut != "OK") Refuse("The image could not be opened:\n" + SrcName + "\n \n" + substring(riOut, 6)
		+ "\n \nNothing was written.");
	CompositeIfPlain();
	getDimensions(RepWidth, RepHeight, riC, riZ, riT);
	//A z stack is measured on its sharpest slice and every slice moved. Its step, and the read-back line
	StackSlices = riZ;
	StackRun = 0;
	if (riZ > 1) StackRun = 1;
	ZStepUm = 0;
	if (StackRun == 1) ZStepUm = ZStepMicrons(SrcPath, SrcSeries);
	riMu = fromCharCode(181) + "m";
	KindLine = StackWords(riZ, riMu);
	//A time series is measured on its frame 1, each frame first matched to its channel's frame 1. Its interval, and the read-back line
	SeriesFrames = riT;
	SeriesRun = 0;
	if (riT > 1) SeriesRun = 1;
	FrameIntervalS = 0;
	FrameStepWords = "";
	if (SeriesRun == 1) {
		FrameIntervalS = FrameIntervalSeconds();
		FrameStepWords = FrameIntervalWords();
		KindLine = SeriesWords(riT);
		//A z stack over time: measured on the slice picked on its frame 1, in every frame, as a time series is
		if (StackRun == 1) KindLine = StackSeriesWords(riZ, riT, riMu);
	}
	if (riC > 7) Refuse("The image has " + d2s(riC, 0) + " channels:\n" + SrcName + "\n \n" + PLUGIN_NAME + " aligns up to seven. Nothing was written.");
	//One channel has nothing to align it to, but a time series' drift is corrected, by Per-image offset
	OneChannelSeries = 0;
	if (riC < 2) {
		if (SeriesRun == 1) {
			if (OffsetKind == "random") OneChannelSeries = 1;
		}
		if (OneChannelSeries == 0) {
			if (SeriesRun == 1) Refuse("The image has one channel:\n" + SrcName + "\n \nWith one channel, only Drift correction applies. Nothing was written.");
			Refuse("The image has one channel:\n" + SrcName + "\n \nAlignment needs at least two. Nothing was written.");
		}
	}
	//The harness's search range, before the short side is checked against it
	if (OffsetKind != "apply") {
		if (ScRange != "") {
			riRangeWhy = SearchRangeRefusal(ScRange);
			if (riRangeWhy != "") Refuse("HARNESS: range= " + riRangeWhy);
			OffsetSearchRange = parseInt(String.trim(ScRange));
			RangeWords = ", as the harness gave it";
		}
	}
	riShort = minOf(RepWidth, RepHeight);
	//A time series' frames are matched within the search range whatever the kind of offset
	riRanged = riMeasures;
	if (SeriesRun == 1) riRanged = 1;
	if (riRanged == 1 && riShort <= 2 * OffsetSearchRange) Refuse("The image is too small for the " + d2s(OffsetSearchRange, 0) + " px search range:\n"
		+ SrcName + " (short side " + d2s(riShort, 0) + " px)\n \nIts short side must be over " + d2s(2 * OffsetSearchRange, 0) + " px. To use a smaller range, set\nthe Search range in Program settings.\nNothing was written.");
	ChannelsDetected = riC;
	ChannelUsed = newArray(ChannelsDetected);
	for (ri = 0; ri < ChannelsDetected; ri++) ChannelUsed[ri] = 1;
	CorrectedChannel = newArray(ChannelsDetected);
	ReadChannelInfo(SrcPath, SrcSeries, ChannelsDetected);
	RepPixelUm = PixelMicrons();
	RepCalibrated = 0;
	if (RepPixelUm > 0) RepCalibrated = 1;
	close("*");
	if (ScTypes != "") {
		//The listed channels take the harness's type, the rest keep the file's
		riTy = split(ScTypes, ",");
		riKeep = BrightfieldChannels;
		BrightfieldChannels = ",";
		for (ri = 0; ri < ChannelsDetected; ri++) {
			riB = 0;
			if (indexOf(riKeep, "," + d2s(ri + 1, 0) + ",") >= 0) riB = 1;
			if (ri < riTy.length) {
				riW = String.trim(riTy[ri]);
				if (riW == "B") {
					riB = 1;
				} else if (riW == "F") {
					riB = 0;
				} else {
					Refuse("HARNESS: types takes F or B per channel, not " + riW);
				}
			}
			if (riB == 1) BrightfieldChannels = BrightfieldChannels + d2s(ri + 1, 0) + ",";
		}
	}
	/* Fewer than two fluorescence channels: refused here for the harness only.
	 * On screen the types can be set right first (a channel the file marks as
	 * transmitted light that is not), and the channel screen refuses it there
	 */
	riFluor = FluorescenceCount();
	//A time series of one brightfield channel: no fluorescence channel to measure the drift on
	if (OneChannelSeries == 1 && riFluor < 1) Refuse("The image's one channel is brightfield, so its drift cannot be measured:\n" + SrcName
		+ "\n \nChannels named BF, DIC, Brightfield or Trans, or marked as transmitted light,\nare read as brightfield. Nothing was written.");
	if (Scripted == 1 && riFluor < 2 && riMeasures == 1 && OneChannelSeries == 0 && DriftOnly == 0) Refuse("Alignment needs at least two fluorescence channels:\n" + SrcName
		+ "\n \nChannels named BF, DIC, Brightfield or Trans, or marked as transmitted light,\nare read as brightfield. Nothing was written.");
	PathList = newArray(SrcPath);
	PathSeries = newArray(1);
	PathSeries[0] = SrcSeries;
	PathName = newArray(SrcName);
	PathKey = newArray(SrcName);
	PathRel = newArray(File.getName(SrcPath));
	PathCount = 1;
}

function FluorescenceCount() {
	fcN = 0;
	for (fcI = 1; fcI <= ChannelsDetected; fcI++) {
		fcB = ChannelIsBrightfield(fcI);
		if (fcB == 0) fcN++;
	}
	return fcN;
}
function PixelMicrons() {
	getPixelSize(pmUnit, pmW, pmH);
	pmMu = fromCharCode(181) + "m";
	pmLower = toLowerCase(pmUnit);
	pmOk = 0;
	if (pmLower == "um") pmOk = 1;
	if (pmLower == pmMu) pmOk = 1;
	if (pmLower == "micron") pmOk = 1;
	if (pmLower == "microns") pmOk = 1;
	if (pmOk == 0) return 0;
	if (pmW <= 0) return 0;
	return pmW;
}
function ReadChannelInfo(rcPath, rcSeries, rcN) {
	ChannelNames = newArray(rcN);
	for (rc = 0; rc < rcN; rc++) ChannelNames[rc] = "";
	BrightfieldChannels = ",";
	rcText = ChannelMetadata(rcPath, rcSeries);
	if (!startsWith(rcText, "OK|")) return;
	rcParts = split(substring(rcText, 3), "|");
	for (rc = 0; rc < rcParts.length; rc++) {
		if (rc >= rcN) continue;
		rcOne = split(rcParts[rc], "\t");
		if (rcOne.length < 2) continue;
		rcNm = rcOne[1];
		if (rcNm == "-") rcNm = "";
		ChannelNames[rc] = rcNm;
		if (rcOne[0] == "B") BrightfieldChannels = BrightfieldChannels + d2s(rc + 1, 0) + ",";
	}
}
//Every channel, as Drift correction alone moves them: "Channel 1 (DAPI), Channel 2 and Channel 3 (BF)"
function DriftMovedWords() {
	dmwOut = "";
	for (dmw = 1; dmw <= ChannelsDetected; dmw++) {
		if (dmw > 1) {
			if (dmw == ChannelsDetected) {
				dmwOut = dmwOut + " and ";
			} else {
				dmwOut = dmwOut + ", ";
			}
		}
		dmwOut = dmwOut + ChannelWords(dmw);
	}
	return dmwOut;
}

function ChannelWords(cwC) {
	cwOut = "Channel " + d2s(cwC, 0);
	cwName = ChannelNames[cwC - 1];
	if (cwName != "") cwOut = cwOut + " (" + cwName + ")";
	return cwOut;
}

/* AN IMAGEJ ZIP READ ONCE: the script functions every Bio-Formats read
 * of a file starts with. Bio-Formats' ZIP reader decompresses the ZIP again
 * for nearly every plane it reads, so a z stack of 68 planes took minutes. A
 * ZIP of one TIFF, as ImageJ saves it, is decompressed once instead, into
 * memory, and Bio-Formats reads the TIFF from there under the TIFF's name in
 * the ZIP, the name its ZIP reader reads it under: zipOnce(path) gives the
 * name to read, and zipDone ends the read. Any other file, a ZIP of anything
 * else or of more than one file, or a TIFF that does not fit beside what is
 * read from it next, is read from its path as before (zipFits): the TIFF as
 * G1 holds it (zipHeapBytes, as HeapArrayBytes counts an array) and the need
 * of the reads to come, which OpenRefusal gives once it has the image's
 * shape, one frame's, must fit in the share of the memory left the
 * memory check counts on. A ZIP so read from its path is refused by
 * OpenRefusal before any plane is read. A test that fails is taken
 * again after one collection before it fails for good (zipCollect), so
 * memory Java has not yet collected, a TIFF just let go above all, never keeps
 * a TIFF from being held. An image opened this way is given what Bio-Formats gives one
 * opened from the ZIP itself (zipAsZip): its title, the Location line of its
 * Info, and its file's name and folder. The rest, its pixels, planes,
 * calibration and metadata, is the same TIFF read by the same reader.
 *
 * ONE FILE'S TIFF IS HELD FROM ONE READ TO THE NEXT (ZipHoldCode), so the
 * reads of an image in a row decompress its ZIP once: zipDone leaves the TIFF
 * mapped while it fits beside the reads to come (zipFits), and notes in Bio-Formats'
 * own map which ZIP it came from, at what length and time. The next read of
 * that ZIP, unchanged, reads the TIFF held. A read of any other ZIP lets it go
 * first, so at most one is held. A read that fails lets it go, and a mapping
 * that is no longer the one SHOC made is never touched. ZipLetGo lets it go
 * before an image opened whole is measured, moved or saved, at each image's
 * end, at every end of a run, and at a run's start, for a run before that
 * ended without it. An image read a plane at a time reads from the TIFF held
 * as long as it is open, so its TIFF is held on: OpenRefusal lets it go
 * when it does not fit beside the image's one frame, and when the next image
 * is another file's.
 * The memory check counts the TIFF held as free, as it was when each read let
 * it go (OpenRefusal). Bio-Formats' map is the thread's own, and the thread
 * the launcher starts ends with the run
 */
function ZipHoldCode() {
	zhOut = "var ZIP_HELD = '\\u0000the ZIP SHOC holds';\n"
		+ "function zipHeld() {\n"
		+ "  try {\n"
		+ "    var v = Packages.loci.common.Location.getMappedId(ZIP_HELD);\n"
		+ "    if (v == null || '' + v == ZIP_HELD) return null;\n"
		+ "    var f = ('' + v).split('\\u0000');\n"
		+ "    if (f.length != 5) return null;\n"
		+ "    return { zip: f[0], name: f[1], stamp: f[2], n: Number(f[3]), handle: f[4] };\n"
		+ "  } catch (e) { return null; }\n"
		+ "}\n"
		+ "function zipMine(h) {\n"
		+ "  var m = Packages.loci.common.Location.getMappedFile(h.name);\n"
		+ "  return m != null && '' + Packages.java.lang.System.identityHashCode(m) == h.handle;\n"
		+ "}\n"
		+ "function zipRelease() {\n"
		+ "  var h = zipHeld();\n"
		+ "  if (h == null) return;\n"
		+ "  if (zipMine(h)) Packages.loci.common.Location.mapFile(h.name, null);\n"
		+ "  Packages.loci.common.Location.mapId(ZIP_HELD, null);\n"
		+ "}\n"
		+ "function zipHeldBytes() {\n"
		+ "  var h = zipHeld();\n"
		+ "  return (h != null && zipMine(h)) ? h.n : 0;\n"
		+ "}\n";
	return zhOut;
}

/* A ZIP's TIFF held for another file than kpPath, let go: the TIFF of
 * an image read a plane at a time is held on while it is open, and an
 * image's reads hold only its own
 */
function ZipKeepOnly(kpPath) {
	kpOld = call("java.lang.System.setProperty", "channel.alignment.zip.keep", kpPath);
	kpOut = eval("script", "" + ZipHoldCode() + "var h = zipHeld();\n"
		+ "if (h != null && h.zip != String(Packages.java.lang.System.getProperty('channel.alignment.zip.keep'))) zipRelease();\n"
		+ "'';");
}

//The need of the reads to come, which a ZIP's TIFF is held beside only when both fit in the share of the memory left the check counts on (zipFits)
function ZipNeedIs(znBytes) {
	znOld = call("java.lang.System.setProperty", "channel.alignment.zip.need", d2s(maxOf(0, znBytes), 0));
	znOld = call("java.lang.System.setProperty", "channel.alignment.zip.share", d2s(MEMORY_SHARE, 6));
}

/* THE SLICE MEASURED, LET GO: ImageJ's Undo keeps a copy of what the
 * last command changed, which is the slice measured, after its image is
 * closed. Let go before an image is moved and saved, so writing never holds it
 */
function UndoLetGo() {
	ulOut = eval("script", "Packages.ij.Undo.reset(); '';");
}

//The ZIP's TIFF held between reads (ZipHoldCode), let go
function ZipLetGo() {
	zlOut = eval("script", "" + ZipHoldCode() + "zipRelease();\n'';");
}

//The bytes of the ZIP's TIFF held between reads, 0 when none
function ZipHeldBytes() {
	zbOut = parseFloat(eval("script", "" + ZipHoldCode() + "'' + zipHeldBytes();"));
	if (isNaN(zbOut)) zbOut = 0;
	return zbOut;
}

/* The bytes of the TIFF in an ImageJ ZIP, a .zip holding one TIFF as ImageJ
 * saves it, from the ZIP's list of files, nothing unzipped. -1 for any
 * other file
 */
function ZipTiffBytes(ztPath) {
	if (!endsWith(toLowerCase(ztPath), ".zip")) return -1;
	ztOld = call("java.lang.System.setProperty", "channel.alignment.zip.list", ztPath);
	ztText = eval("script", "var n = -1;\n"
		+ "var zf = null;\n"
		+ "try {\n"
		+ "  zf = new Packages.java.util.zip.ZipFile(new Packages.java.io.File(String(Packages.java.lang.System.getProperty('channel.alignment.zip.list'))));\n"
		+ "  if (zf.size() == 1) {\n"
		+ "    var ze = zf.entries().nextElement();\n"
		+ "    if (!ze.isDirectory() && /\\.tiff?$/i.test('' + ze.getName()) && Number(ze.getSize()) > 0) n = Number(ze.getSize());\n"
		+ "  }\n"
		+ "} catch (e) {\n"
		+ "  n = -1;\n"
		+ "} finally {\n"
		+ "  if (zf != null) { try { zf.close(); } catch (e2) {} }\n"
		+ "}\n"
		+ "String(n);");
	ztOut = parseFloat(ztText);
	if (isNaN(ztOut)) ztOut = -1;
	return ztOut;
}

/* A ZIP WHOSE TIFF COULD NOT BE HELD EVEN ALONE, found before its first read
 * so it is never unzipped: an ImageJ ZIP, from its list of files,
 * whose TIFF is over 2 GB, or as G1 would hold it does not fit in the share of
 * the memory left the check counts on, beside the need the memory check
 * last gave, none at a run's start (zipFits), that memory counted again
 * before it is refused, after a collection (zipCollect) and with another
 * file's TIFF held counted free, as letting it go makes it. "" for any other file and for
 * a ZIP whose TIFF is held. Else why, with OpenZipBytes and OpenZipNeed, the
 * TIFF alone, set for the words. One script call
 */
function ZipAloneRefusal(zaPath) {
	OpenZipBytes = -1;
	if (!endsWith(toLowerCase(zaPath), ".zip")) return "";
	zaOld = call("java.lang.System.setProperty", "channel.alignment.zip.list", zaPath);
	zaText = eval("script", "" + ZipOnceCode() + "var r = '';\n"
		+ "var zf = null;\n"
		+ "try {\n"
		+ "  var p = String(Packages.java.lang.System.getProperty('channel.alignment.zip.list'));\n"
		+ "  var h = zipHeld();\n"
		+ "  if (!(h != null && h.zip == p && zipMine(h))) {\n"
		+ "    zf = new Packages.java.util.zip.ZipFile(new Packages.java.io.File(p));\n"
		+ "    if (zf.size() == 1) {\n"
		+ "      var ze = zf.entries().nextElement();\n"
		+ "      var n = Number(ze.getSize());\n"
		+ "      if (!ze.isDirectory() && /\\.tiff?$/i.test('' + ze.getName()) && n > 0) {\n"
		+ "        var rt = Packages.java.lang.Runtime.getRuntime();\n"
		+ "        var free = Number(rt.maxMemory()) - (Number(rt.totalMemory()) - Number(rt.freeMemory()));\n"
		+ "        if (n <= 2147483000 && !zipFits(n, free, false)) {\n"
		+ "          free = zipCollect();\n"
		+ "          if (h != null && zipMine(h)) free = free + zipHeapBytes(h.n);\n"
		+ "        }\n"
		+ "        if (n > 2147483000 || !zipFits(n, free, false)) r = String(n);\n"
		+ "      }\n"
		+ "    }\n"
		+ "  }\n"
		+ "} catch (e) {\n"
		+ "  r = '';\n"
		+ "} finally {\n"
		+ "  if (zf != null) { try { zf.close(); } catch (e2) {} }\n"
		+ "}\n"
		+ "r;");
	if (zaText == "") return "";
	zaBytes = parseFloat(zaText);
	if (isNaN(zaBytes)) return "";
	OpenZipBytes = zaBytes;
	OpenZipNeed = HeapArrayBytes(zaBytes);
	OpenZipAlone = 1;
	OpenSkipStage = "Opening";
	MemoryHave = MemoryCanUse(false);
	zaOut = ZipReason("");
	return zaOut;
}

function ZipOnceCode() {
	zcOut = "" + ZipHoldCode() + "function zipHeapBytes(n) {\n"
		+ "  var b = n + 16;\n"
		+ "  var g = 0;\n"
		+ "  try {\n"
		+ "    var c = Packages.java.lang.Class.forName('com.sun.management.HotSpotDiagnosticMXBean');\n"
		+ "    var x = Packages.java.lang.management.ManagementFactory.getPlatformMXBean(c);\n"
		+ "    if (x != null && String(x.getVMOption('UseG1GC').getValue()) == 'true') g = Number(String(x.getVMOption('G1HeapRegionSize').getValue()));\n"
		+ "  } catch (e) { g = 0; }\n"
		+ "  if (g > 0 && b > g / 2) b = g * Math.ceil(b / g);\n"
		+ "  return b;\n"
		+ "}\n"
		+ "function zipFits(n, free, inHeap) {\n"
		+ "  var sp = Packages.java.lang.System;\n"
		+ "  var need = Number(String(sp.getProperty('channel.alignment.zip.need', '0')));\n"
		+ "  var share = Number(String(sp.getProperty('channel.alignment.zip.share', '1')));\n"
		+ "  if (!(need > 0)) need = 0;\n"
		+ "  if (!(share > 0 && share <= 1)) share = 1;\n"
		+ "  var held = zipHeapBytes(n);\n"
		+ "  var left = inHeap ? free + held : free;\n"
		+ "  return held + need <= share * left;\n"
		+ "}\n"
		+ "function zipCollect() {\n"
		+ "  var sp = Packages.java.lang.System;\n"
		+ "  sp.gc();\n"
		+ "  var c = Number(String(sp.getProperty('channel.alignment.zip.collections', '0')));\n"
		+ "  if (!(c >= 0)) c = 0;\n"
		+ "  sp.setProperty('channel.alignment.zip.collections', String(c + 1));\n"
		+ "  var rt = Packages.java.lang.Runtime.getRuntime();\n"
		+ "  return Number(rt.maxMemory()) - (Number(rt.totalMemory()) - Number(rt.freeMemory()));\n"
		+ "}\n"
		+ "function zipOnce(p) {\n"
		+ "  var zo = { id: String(p), zip: '', prev: null, n: 0, stamp: '', handle: '', kept: false, failed: false };\n"
		+ "  if (!/\\.zip$/i.test(zo.id)) return zo;\n"
		+ "  var zf = null;\n"
		+ "  try {\n"
		+ "    var file = new Packages.java.io.File(zo.id);\n"
		+ "    var stamp = String(Number(file.length())) + ' ' + String(Number(file.lastModified()));\n"
		+ "    var h = zipHeld();\n"
		+ "    if (h != null && h.zip == zo.id && h.stamp == stamp && zipMine(h)) {\n"
		+ "      zo.zip = zo.id;\n"
		+ "      zo.id = h.name;\n"
		+ "      zo.kept = true;\n"
		+ "      return zo;\n"
		+ "    }\n"
		+ "    zipRelease();\n"
		+ "    zf = new Packages.java.util.zip.ZipFile(file);\n"
		+ "    if (zf.size() != 1) return zo;\n"
		+ "    var ze = zf.entries().nextElement();\n"
		+ "    var name = '' + ze.getName();\n"
		+ "    var n = Number(ze.getSize());\n"
		+ "    if (ze.isDirectory() || !/\\.tiff?$/i.test(name) || !(n > 0)) return zo;\n"
		+ "    var rt = Packages.java.lang.Runtime.getRuntime();\n"
		+ "    var free = Number(rt.maxMemory()) - (Number(rt.totalMemory()) - Number(rt.freeMemory()));\n"
		+ "    if (n <= 2147483000 && !zipFits(n, free, false)) free = zipCollect();\n"
		+ "    if (n > 2147483000 || !zipFits(n, free, false)) return zo;\n"
		+ "    var buf = Packages.java.lang.reflect.Array.newInstance(Packages.java.lang.Byte.TYPE, n | 0);\n"
		+ "    var got = 0;\n"
		+ "    var ins = zf.getInputStream(ze);\n"
		+ "    try {\n"
		+ "      while (got < n) {\n"
		+ "        var k = Number(ins.read(buf, got | 0, (n - got) | 0));\n"
		+ "        if (k < 0) break;\n"
		+ "        got = got + k;\n"
		+ "      }\n"
		+ "    } finally { ins.close(); }\n"
		+ "    if (got != n) return zo;\n"
		+ "    var L = Packages.loci.common.Location;\n"
		+ "    var bh = new Packages.loci.common.ByteArrayHandle(buf);\n"
		+ "    zo.prev = L.getMappedFile(name);\n"
		+ "    L.mapFile(name, bh);\n"
		+ "    zo.n = n;\n"
		+ "    zo.stamp = stamp;\n"
		+ "    zo.handle = '' + Packages.java.lang.System.identityHashCode(bh);\n"
		+ "    zo.zip = zo.id;\n"
		+ "    zo.id = name;\n"
		+ "  } catch (e) {\n"
		+ "  } finally {\n"
		+ "    if (zf != null) { try { zf.close(); } catch (e2) {} }\n"
		+ "  }\n"
		+ "  return zo;\n"
		+ "}\n"
		+ "function zipDone(zo) {\n"
		+ "  if (zo == null || zo.zip == '') return;\n"
		+ "  if (zo.kept) {\n"
		+ "    if (zo.failed) zipRelease();\n"
		+ "    return;\n"
		+ "  }\n"
		+ "  var L = Packages.loci.common.Location;\n"
		+ "  var m = L.getMappedFile(zo.id);\n"
		+ "  var keep = zo.prev == null && !zo.failed && m != null && '' + Packages.java.lang.System.identityHashCode(m) == zo.handle;\n"
		+ "  if (keep) {\n"
		+ "    var rt = Packages.java.lang.Runtime.getRuntime();\n"
		+ "    var free = Number(rt.maxMemory()) - (Number(rt.totalMemory()) - Number(rt.freeMemory()));\n"
		+ "    keep = zipFits(zo.n, free, true);\n"
		+ "    if (!keep) keep = zipFits(zo.n, zipCollect(), true);\n"
		+ "  }\n"
		+ "  if (keep) L.mapId(ZIP_HELD, [zo.zip, zo.id, zo.stamp, '' + zo.n, zo.handle].join('\\u0000'));\n"
		+ "  else L.mapFile(zo.id, zo.prev);\n"
		+ "  zo.prev = null;\n"
		+ "}\n"
		+ "function zipAsZip(imp, zo) {\n"
		+ "  if (zo.zip == '') return;\n"
		+ "  var sep = '' + Packages.java.io.File.separator;\n"
		+ "  var base = zo.id.substring(zo.id.lastIndexOf(sep) + 1);\n"
		+ "  var t = '' + imp.getTitle();\n"
		+ "  var more = (t.indexOf(base + ' - ') == 0) ? t.substring(base.length) : '';\n"
		+ "  t = zo.zip.substring(zo.zip.lastIndexOf(sep) + 1) + more;\n"
		+ "  if (t.length > 128) t = t.substring(0, 62) + '...' + t.substring(t.length - 62);\n"
		+ "  imp.setTitle(t);\n"
		+ "  var info = imp.getProperty('Info');\n"
		+ "  if (info != null) {\n"
		+ "    var s = '' + info;\n"
		+ "    var was = 'Location = ' + zo.id + '\\n';\n"
		+ "    var now = 'Location = ' + zo.zip + '\\n';\n"
		+ "    var at = s.indexOf('\\n' + was);\n"
		+ "    if (at >= 0) s = s.substring(0, at + 1) + now + s.substring(at + 1 + was.length);\n"
		+ "    else if (s.indexOf(was) == 0) s = now + s.substring(was.length);\n"
		+ "    imp.setProperty('Info', new Packages.java.lang.String(s));\n"
		+ "  }\n"
		+ "  var fi = imp.getOriginalFileInfo();\n"
		+ "  if (fi != null) {\n"
		+ "    var lz = new Packages.loci.common.Location(zo.zip);\n"
		+ "    fi.fileName = '' + lz.getName();\n"
		+ "    var dir = lz.getParent();\n"
		+ "    if (dir != null) {\n"
		+ "      dir = '' + dir;\n"
		+ "      if (dir.length < sep.length || dir.substring(dir.length - sep.length) != sep) dir = dir + sep;\n"
		+ "    }\n"
		+ "    fi.directory = dir;\n"
		+ "  }\n"
		+ "}\n";
	return zcOut;
}

function OpenSeries(osPath, osSeries) {
	osOld = call("java.lang.System.setProperty", "channel.alignment.open.path", osPath);
	osOld = call("java.lang.System.setProperty", "channel.alignment.open.series", d2s(osSeries, 0));
	/* A z stack, a time series or a z stack over time is read a plane at
	 * a time as each is used, by Bio-Formats' virtual stack, its one reader
	 * kept open on the image, and never held whole. Its shape is the header's,
	 * which OpenRefusal read just before (SeriesShape). A flat image, or one
	 * whose header did not read, opens whole
	 */
	OpenedFrames = 0;
	if (ShapePath == osPath && ShapeSeries == osSeries) {
		if (ShapeZ > 1 || ShapeT > 1) OpenedFrames = 1;
	}
	osOld = call("java.lang.System.setProperty", "channel.alignment.open.frames", d2s(OpenedFrames, 0));
	osBefore = nImages;
	//In a function, so the image is held in no global of the script: Nashorn keeps a global's value bound in the compiled script, and the first image opened stayed in memory after it was closed
	osCode = "" + ZipOnceCode() + "(function() {\n"
		+ "var r = 'ERROR|nothing opened';\n"
		+ "var zo = zipOnce(Packages.java.lang.System.getProperty('channel.alignment.open.path'));\n"
		+ "try {\n"
		+ "  var sp = Packages.java.lang.System;\n"
		+ "  var IO = Packages.loci.plugins['in'].ImporterOptions;\n"
		+ "  var o = new IO();\n"
		+ "  o.setId(zo.id);\n"
		+ "  o.setQuiet(true); o.setVirtual(String(sp.getProperty('channel.alignment.open.frames')) == '1'); o.setSplitChannels(false);\n"
		+ "  o.setSplitFocalPlanes(false); o.setSplitTimepoints(false);\n"
		+ "  o.setStackFormat(IO.VIEW_HYPERSTACK); o.setStackOrder(IO.ORDER_XYCZT);\n"
		+ "  o.setColorMode(IO.COLOR_MODE_DEFAULT); o.setAutoscale(true);\n"
		+ "  o.setOpenAllSeries(false); o.setConcatenate(false); o.setGroupFiles(false);\n"
		+ "  var s = parseInt(String(sp.getProperty('channel.alignment.open.series')), 10);\n"
		+ "  o.clearSeries(); o.setSeriesOn(s, true);\n"
		+ "  var imps = Packages.loci.plugins.BF.openImagePlus(o);\n"
		+ "  if (imps == null || imps.length < 1) throw 'Bio-Formats returned no image';\n"
		+ "  zipAsZip(imps[0], zo);\n"
		+ "  imps[0].show();\n"
		+ "  r = 'OK';\n"
		+ "} catch (e) { zo.failed = true; r = 'ERROR|' + e; } finally { zipDone(zo); }\n"
		+ "return r;\n"
		+ "})();";
	osOut = eval("script", osCode);
	if (osOut == "") osOut = "ERROR|the opening script did not run";
	if (osOut == "OK") {
		if (nImages <= osBefore) osOut = "ERROR|no image came back";
	}
	//An ImageJ TIFF's own frame interval, which Bio-Formats loses
	if (osOut == "OK") KeepStatedInterval(osPath);
	if (osOut != "OK") OpenedFrames = 0;
	return osOut;
}
function SeriesCount(scPath) {
	scOld = call("java.lang.System.setProperty", "channel.alignment.meta.path", scPath);
	scCode = "" + ZipOnceCode() + "var r = '1';\n"
		+ "var zo = zipOnce(Packages.java.lang.System.getProperty('channel.alignment.meta.path'));\n"
		+ "try {\n"
		+ "  var rd = new Packages.loci.formats.ImageReader();\n"
		+ "  rd.setGroupFiles(false);\n"
		+ "  try {\n"
		+ "    rd.setId(zo.id);\n"
		+ "    r = '' + rd.getSeriesCount();\n"
		+ "  } finally { rd.close(); }\n"
		+ "} catch (e) { zo.failed = true; r = '1'; } finally { zipDone(zo); }\n"
		+ "r;";
	scOut = eval("script", scCode);
	scN = parseInt(scOut);
	if (isNaN(scN)) scN = 1;
	return scN;
}
function ChannelMetadata(cmPath, cmSeries) {
	cmOld = call("java.lang.System.setProperty", "channel.alignment.meta.path", cmPath);
	cmOld = call("java.lang.System.setProperty", "channel.alignment.meta.series", d2s(cmSeries, 0));
	cmCode = "" + ZipOnceCode() + "var r = '';\n"
		+ "var zo = zipOnce(Packages.java.lang.System.getProperty('channel.alignment.meta.path'));\n"
		+ "try {\n"
		+ "  var sp = Packages.java.lang.System;\n"
		+ "  var rd = new Packages.loci.formats.ImageReader();\n"
		+ "  var meta = Packages.loci.formats.MetadataTools.createOMEXMLMetadata();\n"
		+ "  rd.setMetadataStore(meta);\n"
		+ "  rd.setGroupFiles(false);\n"
		+ "  try {\n"
		+ "  rd.setId(zo.id);\n"
		+ "  var s = parseInt(String(sp.getProperty('channel.alignment.meta.series')), 10);\n"
		+ "  var nc = meta.getChannelCount(s);\n"
		+ "  var parts = [];\n"
		+ "  for (var k = 0; k < nc; k++) {\n"
		+ "    var nm = null; var il = null; var cm = null;\n"
		+ "    try { nm = meta.getChannelName(s, k); } catch (e1) {}\n"
		+ "    try { il = meta.getChannelIlluminationType(s, k); } catch (e2) {}\n"
		+ "    try { cm = meta.getChannelContrastMethod(s, k); } catch (e3) {}\n"
		+ "    var name = (nm == null) ? '' : String(nm).replace(/[|\\t\\r\\n]/g, ' ');\n"
		+ "    var bf = false;\n"
		+ "    if (il != null && String(il).toLowerCase().indexOf('transmitted') >= 0) bf = true;\n"
		+ "    if (cm != null) { var c = String(cm).toLowerCase(); if (c == 'brightfield' || c == 'dic' || c == 'phase') bf = true; }\n"
		+ "    var low = name.toLowerCase();\n"
		+ "    if (low.indexOf('brightfield') >= 0 || low.indexOf('bright field') >= 0) bf = true;\n"
		+ "    var words = low.split(/[^a-z0-9]+/);\n"
		+ "    for (var w = 0; w < words.length; w++) {\n"
		+ "      if (words[w] == 'bf' || words[w] == 'dic') bf = true;\n"
		+ "      if (words[w] == 'trans' || words[w] == 'transmitted' || words[w] == 'transmission') bf = true;\n"
		+ "    }\n"
		+ "    parts.push((bf ? 'B' : 'F') + '\\t' + (name == '' ? '-' : name));\n"
		+ "  }\n"
		+ "  } finally { rd.close(); }\n"
		+ "  r = 'OK|' + parts.join('|');\n"
		+ "} catch (e) { zo.failed = true; r = 'ERROR|' + e; } finally { zipDone(zo); }\n"
		+ "r;";
	cmOut = eval("script", cmCode);
	return cmOut;
}
/////////////////// the memory and disk checks ///////////////////////

/* WHAT THIS IMAGEJ CAN USE, in bytes, and whether a need fits in it: FluoroMAP
 * Setup's MemoryCanUse and MemoryFits, unchanged. The heap's maximum less
 * what it holds now, times MEMORY_SHARE, collected first only when the quick
 * reading says no. -1, or 1 for fits, when the memory does not read
 */
function MemoryCanUse(mcCollect) {
	mcGc = "";
	if (mcCollect) mcGc = "Packages.java.lang.System.gc(); ";
	mcText = eval("script", "var r = Packages.java.lang.Runtime.getRuntime(); " + mcGc
		+ "String(r.maxMemory() - (r.totalMemory() - r.freeMemory()));");
	mcFree = parseFloat(mcText);
	if (isNaN(mcFree)) return -1;
	mcOut = mcFree * MEMORY_SHARE;
	return mcOut;
}

function MemoryFits(mbNeed) {
	MemoryHave = MemoryCanUse(false);
	if (MemoryHave < 0) return 1;
	if (mbNeed <= MemoryHave) return 1;
	MemoryHave = MemoryCanUse(true);
	if (MemoryHave < 0) return 1;
	if (mbNeed <= MemoryHave) return 1;
	return 0;
}

//This computer's memory in all, in bytes, -1 when Java does not say (Setup's)
function PhysicalMemoryBytes() {
	pmText = eval("script", "var t = -1; var b = Packages.java.lang.management.ManagementFactory.getOperatingSystemMXBean(); "
		+ "try { t = b.getTotalMemorySize(); } catch (e) { try { t = b.getTotalPhysicalMemorySize(); } catch (e2) { t = -1; } } "
		+ "String(t);");
	pmOut = parseFloat(pmText);
	if (isNaN(pmOut)) pmOut = -1;
	return pmOut;
}

//The free space on the drive holding dfPath, in bytes, -1 when it does not read (Setup's)
function DiskFreeBytes(dfPath) {
	dfOld = call("java.lang.System.setProperty", "fluoromap.disk.path", dfPath);
	dfText = eval("script", "var f = new Packages.java.io.File(String(Packages.java.lang.System.getProperty('fluoromap.disk.path'))); "
		+ "String(f.exists() ? f.getUsableSpace() : -1);");
	dfOut = parseFloat(dfText);
	if (isNaN(dfOut)) dfOut = -1;
	if (dfOut <= 0) dfOut = -1;
	return dfOut;
}

//A number of bytes in words: MB under a gigabyte, GB to one decimal above (Setup's)
function BytesWords(bwBytes) {
	bwMb = bwBytes / 1048576;
	if (bwMb < 1024) {
		bwOut = d2s(round(bwMb + 0.4999), 0) + " MB";
		return bwOut;
	}
	bwOut = d2s(bwMb / 1024, 1) + " GB";
	return bwOut;
}

/* A refusal's two numbers in words: the need rounded up and what
 * ImageJ can use rounded down, in BytesWords' units, MB under a gigabyte and
 * GB to one decimal above, so the two never print the same number. brUp 1
 * for a need, 0 for what ImageJ can use. BytesWords is Setup's, unchanged
 */
function BytesWordsRounded(brBytes, brUp) {
	brMb = brBytes / 1048576;
	brUnit = " MB";
	brPlaces = 0;
	brN = brMb;
	if (brMb >= 1024) {
		brUnit = " GB";
		brPlaces = 1;
		brN = brMb / 1024 * 10;
	}
	brWhole = floor(brN);
	if (brUp == 1 && brWhole < brN) brWhole = brWhole + 1;
	if (brPlaces == 1) brWhole = brWhole / 10;
	brOut = d2s(brWhole, brPlaces) + brUnit;
	return brOut;
}

/* What to do about an image too large to open, for a message: more memory
 * for ImageJ when this computer has it, otherwise a smaller file (Setup's)
 */
function MemoryAdvice(maNeed, maAgain) {
	maSplit = "split the file into smaller files, such as one stage position or a\nshorter stretch of time each, and use those.";
	maMore = "Give ImageJ more memory in Edit > Options > Memory & Threads, then restart\nImageJ and run " + maAgain + " again.";
	maRam = PhysicalMemoryBytes();
	if (maRam < 0) {
		maOut = maMore + " Or " + maSplit;
		return maOut;
	}
	maRamWords = BytesWords(maRam);
	if (maNeed <= 0.8 * maRam * MEMORY_SHARE) {
		maOut = maMore + " This computer has " + maRamWords + " in all.\nOr " + maSplit;
		return maOut;
	}
	maOut = "This computer has " + maRamWords + " of memory in all, which is not enough.\nInstead, " + maSplit;
	return maOut;
}

//Bytes a pixel for a Bio-Formats pixel type, 2 for one not known here (Setup's)
function PixelTypeBytes(ptType) {
	ptType = toLowerCase(ptType);
	if (ptType == "int8" || ptType == "uint8" || ptType == "bit") return 1;
	if (ptType == "int16" || ptType == "uint16") return 2;
	if (ptType == "int32" || ptType == "uint32" || ptType == "float") return 4;
	if (ptType == "double") return 8;
	return 2;
}

/* A SERIES' SHAPE FROM ITS HEADER, its pixels never read: ShapeW, ShapeH,
 * ShapeC, ShapeZ and ShapeT, and ShapeBytes, its pixels in bytes as Setup's
 * HeaderBytes counts them, every channel, plane and frame at its bytes a
 * pixel, an RGB sample four thirds of a byte (ImageJ holds RGB as ints).
 * Bio-Formats' reader, which OpenSeries opens through, so z and t are the
 * SizeZ and SizeT the image would open with. ShapeBytes -1 and the rest 0
 * when the header does not read: every check takes that as no check, and the
 * file fails, if it fails, where it is opened. The path and series travel in
 * system properties, so no path is quoted into code.
 */
function SeriesShape(ssPath, ssSeries) {
	ShapeW = 0;
	ShapeH = 0;
	ShapeC = 0;
	ShapeZ = 0;
	ShapeT = 0;
	ShapeBytes = -1;
	ShapePlaneBytes = -1;
	ShapePath = ssPath;
	ShapeSeries = ssSeries;
	ssOld = call("java.lang.System.setProperty", "channel.alignment.shape.path", ssPath);
	ssOld = call("java.lang.System.setProperty", "channel.alignment.shape.series", d2s(ssSeries, 0));
	ssCode = "" + ZipOnceCode() + "var r = '';\n"
		+ "var zo = zipOnce(Packages.java.lang.System.getProperty('channel.alignment.shape.path'));\n"
		+ "try {\n"
		+ "  var sp = Packages.java.lang.System;\n"
		+ "  var rd = new Packages.loci.formats.ImageReader();\n"
		+ "  rd.setGroupFiles(false);\n"
		+ "  try {\n"
		+ "    rd.setId(zo.id);\n"
		+ "    var s = parseInt(String(sp.getProperty('channel.alignment.shape.series')), 10);\n"
		+ "    if (s >= 0 && s < rd.getSeriesCount()) {\n"
		+ "      rd.setSeries(s);\n"
		+ "      r = rd.getSizeX() + '|' + rd.getSizeY() + '|' + rd.getSizeC() + '|' + rd.getSizeZ() + '|' + rd.getSizeT()\n"
		+ "        + '|' + Packages.loci.formats.FormatTools.getPixelTypeString(rd.getPixelType()) + '|' + rd.getRGBChannelCount();\n"
		+ "    }\n"
		+ "  } finally { rd.close(); }\n"
		+ "} catch (e) { zo.failed = true; r = ''; } finally { zipDone(zo); }\n"
		+ "r;";
	ssOut = eval("script", ssCode);
	ssP = split(ssOut, "|");
	if (ssP.length < 7) return;
	ssW = parseFloat(ssP[0]);
	ssH = parseFloat(ssP[1]);
	ssC = parseFloat(ssP[2]);
	ssZ = parseFloat(ssP[3]);
	ssT = parseFloat(ssP[4]);
	ssRgb = parseFloat(ssP[6]);
	if (isNaN(ssW) || isNaN(ssH) || isNaN(ssC) || isNaN(ssZ) || isNaN(ssT)) return;
	ShapeW = ssW;
	ShapeH = ssH;
	ShapeC = ssC;
	ShapeZ = ssZ;
	ShapeT = ssT;
	ssB = PixelTypeBytes(ssP[5]);
	if (ssRgb > 1 && ssB < 4 / 3) ssB = 4 / 3;
	ShapeBytes = ssW * ssH * ssC * ssZ * ssT * ssB;
	//One plane, an array of its own, an RGB plane one int a pixel for its three samples
	ShapePlaneBytes = ssW * ssH * ssB;
	if (ssRgb > 1 && ssB == 4 / 3) ShapePlaneBytes = ssW * ssH * 4;
}

/* G1'S REGION SIZE in bytes, read once a run from HotSpot's diagnostic bean.
 * G1 holds an array larger than half a region in whole regions
 * of its own, the rest of the last one left empty. 0 when the collector is
 * not G1 or the size does not read, so nothing is rounded, as a memory that
 * does not read is no check
 */
function HeapRegionBytes() {
	if (HeapRegion > -2) return HeapRegion;
	hrText = eval("script", "var r = 0;\n"
		+ "try {\n"
		+ "  var c = Packages.java.lang.Class.forName('com.sun.management.HotSpotDiagnosticMXBean');\n"
		+ "  var b = Packages.java.lang.management.ManagementFactory.getPlatformMXBean(c);\n"
		+ "  if (b != null && String(b.getVMOption('UseG1GC').getValue()) == 'true')\n"
		+ "    r = Number(String(b.getVMOption('G1HeapRegionSize').getValue()));\n"
		+ "} catch (e) { r = 0; }\n"
		+ "String(r);");
	HeapRegion = parseFloat(hrText);
	if (isNaN(HeapRegion) || HeapRegion < 0) HeapRegion = 0;
	return HeapRegion;
}

/* AN ARRAY OF haBytes BYTES AS THE HEAP HOLDS IT: with its
 * 16-byte header, and under G1, when that is over half a region, in whole
 * regions (HeapRegionBytes)
 */
function HeapArrayBytes(haBytes) {
	haOut = haBytes + 16;
	haRegion = HeapRegionBytes();
	if (haRegion <= 0) return haOut;
	if (haOut <= haRegion / 2) return haOut;
	haOut = haRegion * Math.ceil(haOut / haRegion);
	return haOut;
}

//The smallest size at or above fsN whose only prime factors are 2, 3 and 5, a side of the correlation's padded arrays (Correlation.groovy's fastSize)
function FastSize(fsN) {
	fsFrom = maxOf(round(fsN), 1);
	for (fsM = fsFrom; fsM < 2 * fsFrom + 8; fsM++) {
		fsR = fsM;
		while (fsR % 2 == 0) fsR = fsR / 2;
		while (fsR % 3 == 0) fsR = fsR / 3;
		while (fsR % 5 == 0) fsR = fsR / 5;
		if (fsR == 1) return fsM;
	}
	return fsFrom;
}

/* THE MEMORY SHOC NEEDS FOR ONE IMAGE, in bytes, from its pixels inBytes, its
 * width and height, and whether it is to be measured (inMeasures 1) or only
 * moved and saved: the largest of its open, its move and save, and its
 * measurement, the measured counts above, each array as the heap holds it
 * (HeapArrayBytes), and NEED_REGIONS regions more. The image is
 * ShapePlaneBytes planes, each an array. A pair is measured on NEED_PAIR_F32
 * 32-bit planes and the correlation's padded arrays, two of rows x 2 columns
 * and one of rows x columns, 4 bytes each, a side the plane's and the search
 * range's (FastSize). A z stack, a time series or both is read a plane at a
 * time and never held whole, so what it holds of the image is one
 * frame's channels at one slice, of ShapeZ slices and ShapeT frames, the
 * header's counts, and each need counts the reader's planes. A z stack is
 * measured on one slice cut from it, a time series on its frame 1,
 * each frame of a z stack over time on its own sharpest slice.
 * A series' drift and each frame's channels are matched
 * frame after frame, which holds more beside the pair (NEED_SERIES_CORR,
 * NEED_SERIES_MB), and measuring what is cut from such an image holds
 * NEED_MEASURE_MB more
 */
function ImageNeedBytes(inBytes, inW, inH, inMeasures) {
	inPlaneBytes = ShapePlaneBytes;
	if (inPlaneBytes <= 0) inPlaneBytes = inBytes / maxOf(1, ShapeC * ShapeZ * ShapeT);
	inPlane = HeapArrayBytes(inPlaneBytes);
	inImage = inPlane * inBytes / inPlaneBytes;
	inF32 = HeapArrayBytes(inW * inH * 4);
	inSlice = inImage / maxOf(1, ShapeZ * ShapeT);
	inRoom = NEED_REGIONS * HeapRegionBytes();
	//A z stack, a time series or both is read a plane at a time, never held whole: what it holds of the image is one frame's channels at one slice, and the reader's planes
	inRead = 0;
	if (ShapeZ > 1 || ShapeT > 1) {
		inImage = inSlice;
		inRead = NEED_READ_PLANES * inPlane;
	}
	inOut = NEED_OPEN * inImage + NEED_OPEN_PLANES * inPlane + inRead;
	inWrite = NEED_WRITE * inImage + NEED_WRITE_F32 * inF32 + inRead;
	if (inWrite > inOut) inOut = inWrite;
	inCols = FastSize(inW + OffsetSearchRange);
	inRows = FastSize(inH + OffsetSearchRange);
	inCorr = 2 * HeapArrayBytes(inRows * inCols * 8) + HeapArrayBytes(inRows * inCols * 4);
	inPair = NEED_PAIR_F32 * inF32 + NEED_CORR * inCorr + inRead;
	if (ShapeT > 1) {
		//A series' frames matched one after another
		inPair = inPair + NEED_SERIES_CORR * inCorr + NEED_SERIES_MB * 1048576;
		inDrift = inImage + inPair;
		if (inDrift > inOut) inOut = inDrift;
	}
	if (inMeasures != 1) return inOut + inRoom;
	inMeasure = NEED_MEASURE * inSlice + inPair;
	//Measuring what is cut from an image read a plane at a time holds a fixed amount more
	if (ShapeZ > 1 || ShapeT > 1) inMeasure = inMeasure + NEED_MEASURE_MB * 1048576;
	if (inMeasure > inOut) inOut = inMeasure;
	return inOut + inRoom;
}

/* WHY AN IMAGE IS NOT OPENED, "" when it is: an image of another kind
 * than the run's (KindRefusal), read
 * from its header so it is never opened whole only to be refused, or a need
 * above what this ImageJ can use. orMeasures 1 when it is
 * to be measured, 0 when only moved and saved. Sets OpenSkipStage, the stage
 * the skipped images name, and leaves the header's reading in the Shape
 * variables and the need in ShapeNeed, -1 when it was not worked out
 */
function OpenRefusal(orPath, orSeries, orMeasures) {
	//Another file's ZIP held is let go, and what this image's reads hold beside its TIFF is not known until its shape is
	ZipKeepOnly(orPath);
	ZipNeedIs(0);
	//A ZIP listed unread, its TIFF too large to hold even alone, is not read now either while that holds
	if (indexOf(ZipAlonePaths, "|" + orPath + "|") >= 0) {
		orWhy = ZipAloneRefusal(orPath);
		if (orWhy != "") return orWhy;
	}
	SeriesShape(orPath, orSeries);
	ShapeNeed = -1;
	OpenZipBytes = -1;
	OpenSkipStage = "Measuring";
	orKind = KindRefusal(ShapeZ, ShapeT);
	if (orKind != "") return orKind;
	if (ShapeBytes < 0) return "";
	ShapeNeed = ImageNeedBytes(ShapeBytes, ShapeW, ShapeH, orMeasures);
	//A ZIP's TIFF held from one read to the next counts as free, as it was when each read let it go, so the check answers as before. One array, as the heap holds it
	orHeld = ZipHeldBytes();
	if (orHeld > 0) orHeld = HeapArrayBytes(orHeld);
	orHeld = MEMORY_SHARE * orHeld;
	orFits = MemoryFits(ShapeNeed - orHeld);
	if (MemoryHave >= 0) MemoryHave = MemoryHave + orHeld;
	/* A ZIP's TIFF stays held for the image's reads only when it fits beside
	 * them, its one frame's need. An image read a plane at a time reads
	 * from the TIFF held as long as it is open. Else the TIFF is let go, and the
	 * image refused below. MemoryHave can be MemoryFits' first count,
	 * taken without a collection, so the memory is counted again after one
	 * before the TIFF is let go
	 */
	ZipNeedIs(ShapeNeed);
	orLet = 0;
	if (orFits == 1 && orHeld > 0 && MemoryHave >= 0) {
		if (MemoryHave - orHeld < ShapeNeed) MemoryHave = ZipCollectedCanUse(orHeld);
		if (MemoryHave - orHeld < ShapeNeed) {
			ZipLetGo();
			orLet = 1;
		}
	}
	/* A ZIP whose TIFF is not held is refused before any plane is read.
	 * Read from the ZIP itself, every plane unzips it again, hours for a long
	 * stack. A TIFF to be read from memory is held by now, and one held and
	 * kept is never looked at again
	 */
	orZip = -1;
	if (orHeld <= 0 || orLet == 1) orZip = ZipTiffBytes(orPath);
	if (orZip > 0) {
		OpenZipBytes = orZip;
		OpenZipNeed = HeapArrayBytes(orZip) + ShapeNeed;
		OpenZipAlone = 0;
		OpenSkipStage = "Opening";
		orOut = ZipReason("");
		return orOut;
	}
	if (orFits == 1) return "";
	OpenSkipStage = "Opening";
	orOut = "Too large for the memory ImageJ can use: it needs about " + BytesWordsRounded(ShapeNeed, 1) + " and ImageJ can use " + BytesWordsRounded(MemoryHave, 0);
	return orOut;
}

//The words that stop the run on an image OpenRefusal found too large. tlWhat is "The image" or "The representative image"
function TooLargeWords(tlWhat, tlName) {
	//A ZIP whose TIFF is not held has its own words
	if (OpenZipBytes > 0) {
		tlOut = ZipTooLargeWords(tlWhat, tlName);
		return tlOut;
	}
	tlAdvice = MemoryAdvice(ShapeNeed, ProgramName);
	tlOut = tlWhat + " is too large for the memory ImageJ can use:\n" + tlName + "\n \n"
		+ PLUGIN_NAME + " needs about " + BytesWordsRounded(ShapeNeed, 1) + " to align it, and ImageJ can use " + BytesWordsRounded(MemoryHave, 0) + ".\n \n"
		+ tlAdvice + "\n \nNothing was written.";
	return tlOut;
}

/* What ImageJ can use after a collection, as MemoryCanUse(true), with zcHeld,
 * a TIFF held, counted free, for a test that has failed to be taken again
 * before it fails for good. MemoryHave when the memory does not read
 */
function ZipCollectedCanUse(zcHeld) {
	ZipCollectionCounted();
	zcHave = MemoryCanUse(true);
	if (zcHave < 0) return MemoryHave;
	zcOut = zcHave + zcHeld;
	return zcOut;
}

//Each collection a ZIP's test takes, counted in a property the checks read, as zipCollect counts its own
function ZipCollectionCounted() {
	zkText = call("java.lang.System.getProperty", "channel.alignment.zip.collections", "0");
	zkN = parseInt(zkText);
	if (isNaN(zkN)) zkN = 0;
	zkOld = call("java.lang.System.setProperty", "channel.alignment.zip.collections", d2s(zkN + 1, 0));
}

/* Why a ZIP whose TIFF is not held is refused, after zrLead: "" for
 * the images skipped ("A ZIP ..."), "The representative image is " for the
 * representative chosen
 */
function ZipReason(zrLead) {
	zrWhat = "A ZIP";
	if (zrLead != "") zrWhat = zrLead + "a ZIP";
	if (OpenZipBytes > 2147483000) {
		zrOut = zrWhat + " whose TIFF is over 2 GB, more than " + PLUGIN_NAME + " unzips in memory. Unzip it and choose the TIFF";
		return zrOut;
	}
	zrOut = zrWhat + " too large to unzip in the memory ImageJ can use";
	zrAbout = "about ";
	if (OpenZipAlone == 1) zrAbout = "more than ";
	if (MemoryHave >= 0) zrOut = zrOut + ": it needs " + zrAbout + BytesWordsRounded(OpenZipNeed, 1) + " and ImageJ can use " + BytesWordsRounded(MemoryHave, 0);
	zrOut = zrOut + ". Unzip it and choose the TIFF";
	if (ZipMoreMemoryHelps() == 1) zrOut = zrOut + ", or give ImageJ more memory";
	return zrOut;
}

//1 when more memory for ImageJ would let the ZIP's TIFF be held: under 2 GB, and its need within what this computer has, as MemoryAdvice judges
function ZipMoreMemoryHelps() {
	if (OpenZipBytes > 2147483000) return 0;
	zmRam = PhysicalMemoryBytes();
	if (zmRam < 0) return 0;
	if (OpenZipNeed <= 0.8 * zmRam * MEMORY_SHARE) return 1;
	return 0;
}

/* The words that stop the run on a ZIP whose TIFF is not held: unzip
 * it, or give ImageJ more memory when this computer has enough for its TIFF
 * to be held, never for a TIFF over 2 GB. zwWhat is "The image" or "The
 * representative image"
 */
function ZipTooLargeWords(zwWhat, zwName) {
	if (OpenZipBytes > 2147483000) {
		zwOut = zwWhat + " is a ZIP too large to unzip in memory:\n" + zwName + "\n \n"
			+ "Its TIFF is over 2 GB, more than " + PLUGIN_NAME + " unzips in memory.\n"
			+ "Unzip it and choose the TIFF instead.\n \nNothing was written.";
		return zwOut;
	}
	zwOut = zwWhat + " is a ZIP too large to unzip in the memory ImageJ can use:\n" + zwName + "\n \n";
	zwAbout = "about ";
	if (OpenZipAlone == 1) zwAbout = "more than ";
	if (MemoryHave >= 0) zwOut = zwOut + PLUGIN_NAME + " needs " + zwAbout + BytesWordsRounded(OpenZipNeed, 1) + " to unzip and align it, and ImageJ can use " + BytesWordsRounded(MemoryHave, 0) + ".\n";
	zwOut = zwOut + "Unzip it and choose the TIFF instead.";
	if (ZipMoreMemoryHelps() == 1) {
		zwOut = zwOut + " Or give ImageJ more memory in Edit > Options > Memory &\nThreads, then restart ImageJ and run " + ProgramName + " again. This computer has " + BytesWords(PhysicalMemoryBytes()) + " in all.";
	}
	zwOut = zwOut + "\n \nNothing was written.";
	return zwOut;
}

/* THE DISK CHECK, before anything is written: "" when drBytes, the
 * pixels of the images about to be saved, fit on the drive that takes them
 * with DISK_SPARE to spare, else the words that say so. The images an earlier
 * output lists, which this run deletes before it writes (RemoveEarlier),
 * count as freed. The drive is read at the output folder, or the nearest
 * folder above it that is there. No check when it does not read
 */
function DiskRefusal(drBytes, drWhat) {
	if (drBytes <= 0) return "";
	drAt = OutDir;
	while (drAt != "" && !File.isDirectory(drAt)) drAt = ParentOf(drAt);
	if (drAt == "") return "";
	drFree = DiskFreeBytes(drAt);
	if (drFree < 0) return "";
	drEarlier = 0;
	if (ReplacePending == 1) drEarlier = EarlierWrittenBytes();
	if (drBytes + DISK_SPARE <= drFree + drEarlier) return "";
	drOut = "There is not enough disk space to save " + drWhat + " in\n" + OutDir + "\n \n"
		+ "Saving needs about " + BytesWords(drBytes) + ", plus " + BytesWords(DISK_SPARE) + " kept free. The drive has " + BytesWords(drFree) + " free.";
	return drOut;
}

//The bytes of the images an earlier output lists as written, which RemoveEarlier deletes before this run writes
function EarlierWrittenBytes() {
	ewPath = DetailsDir + WRITTEN_FILE;
	if (!File.exists(ewPath)) return 0;
	ewLines = split(File.openAsString(ewPath), "\n");
	ewOut = 0;
	for (ew = 0; ew < ewLines.length; ew++) {
		ewRel = replace(ewLines[ew], "\r", "");
		if (ewRel == "") continue;
		if (indexOf(ewRel, "..") >= 0) continue;
		if (startsWith(ewRel, "/")) continue;
		if (indexOf(ewRel, ":") >= 0) continue;
		if (File.exists(OutDir + ewRel)) ewOut = ewOut + File.length(OutDir + ewRel);
	}
	return ewOut;
}

function OpenIndex(i) {
	OpenFailed = 0;
	OpenError = "";
	//An image of another kind than the run's or one too large is left unopened
	OpenSkip = OpenRefusal(PathList[i], PathSeries[i], 1);
	if (OpenSkip != "") {
		ZipLetGo();
		OpenFailed = 1;
		OpenError = OpenSkip;
		newImage("Original Image", "16-bit black", 1, 1, 1);
		SetChannelPositions();
		return;
	}
	oiOut = OpenSeries(PathList[i], PathSeries[i]);
	//Its ZIP's TIFF let go before anything is measured, unless the image is read from it a plane at a time
	if (OpenedFrames != 1) ZipLetGo();
	if (oiOut != "OK") {
		OpenFailed = 1;
		OpenError = substring(oiOut, 6);
		newImage("Original Image", "16-bit black", 1, 1, 1);
		SetChannelPositions();
		return;
	}
	CompositeIfPlain();
	rename("Original Image");
	//Each channel's plane, before a slice or frame is picked on it: the cuts below keep every channel
	SetChannelPositions();
	//A z stack: its sharpest slice alone is measured. A time series: its frame 1, the series kept beside it for its frames' matches when KeepSeries is 1. A z stack over time: the slice picked on its frame 1, cut from frame 1, the whole kept beside it when KeepSeries is 1, each frame then matched on its own sharpest slice
	SlicePlane(i);
	FramePlane(i);
	if (FallbackPixelUm > 0) {
		oiUm = PixelMicrons();
		if (oiUm <= 0) {
			getDimensions(oiW, oiH, oiC, oiZ, oiT);
			run("Properties...", "channels=" + d2s(oiC, 0) + " slices=" + d2s(oiZ, 0) + " frames=" + d2s(oiT, 0) + " pixel_width=" + d2s(FallbackPixelUm, 9) + " pixel_height=" + d2s(FallbackPixelUm, 9) + " voxel_depth=1 unit=micron");
		}
	}
}
/* channelPosition for the current image: channel c at slice c, for every
 * channel it holds up to the run's count, 0 past its end. The slice and frame
 * matches read it (SharpestInFrame, DriftChannel, SeriesChannels), so
 * OpenIndex sets it before a slice is picked, and SaveOutputs on the image it
 * opens again, before Apply offset's drift is matched
 */
function SetChannelPositions() {
	getDimensions(scpW, scpH, scpC, scpZ, scpT);
	channelPosition = newArray(maxOf(1, ChannelsDetected));
	for (scp = 0; scp < ChannelsDetected; scp++) {
		channelPosition[scp] = 0;
		if (scp < scpC) channelPosition[scp] = scp + 1;
	}
}
function ImageIsUsable(idx) {
	iuName = PathName[idx];
	if (OpenFailed == 1) {
		if (OpenSkip != "") {
			RecordSkip(iuName, OpenSkipStage, OpenSkip);
		} else {
			RecordSkip(iuName, "Opening", "Could not be opened: " + OpenError);
		}
		RecUsable[idx] = 0;
		return false;
	}
	getDimensions(iuW, iuH, iuC, iuZ, iuT);
	if (iuC != ChannelsDetected) {
		RecordSkip(iuName, "Measuring", d2s(iuC, 0) + " channels where the representative image has " + d2s(ChannelsDetected, 0));
		RecUsable[idx] = 0;
		return false;
	}
	iuShort = minOf(iuW, iuH);
	if (iuShort <= 2 * OffsetSearchRange) {
		iuReason = "Too small for the " + d2s(OffsetSearchRange, 0) + " px search range (short side " + d2s(iuShort, 0) + " px)";
		RecordSkip(iuName, "Measuring", iuReason);
		RecUsable[idx] = 0;
		return false;
	}
	RecUsable[idx] = 1;
	return true;
}
function ChooseFileWindow(cfiTitle, cfiStart) {
	cfiQ = JsQuote(cfiStart);
	cfiT = JsQuote(cfiTitle);
	cfiOut = eval("script", "(function () { try { var start = " + cfiQ + "; "
		+ "if (start != '') Packages.ij.io.OpenDialog.setDefaultDirectory(start); "
		+ "var p = new Packages.ij.io.OpenDialog(" + cfiT + ").getPath(); "
		+ "if (p == null || ('' + p) == '') return 'CLOSED'; "
		+ "return 'OK|' + ('' + p).replace(/\\\\/g, '/'); } catch (e) { return 'ERROR|' + e; } })();");
	if (cfiOut == "") cfiOut = "ERROR|the chooser's script did not run";
	return cfiOut;
}

/* ImageIsUsable's record of a skipped image. One image has no list of
 * skipped images: what cannot be aligned is refused in words before any work
 * (ReadImage), so this records nothing.
 */
function RecordSkip(name, stage, reason) {
	return;
}

////////////////////////////// the channel screen ///////////////////////////////

/* THE CHANNEL SCREEN: each channel's type and whether to align it, the
 * reference, and the pixel size when the file has none. The reference
 * is suggested first (ChooseReferenceOne) from the one field, so the screen
 * shows it and says why. A changed type changes which channels can be the
 * reference, so the suggestion is taken again and the screen shown again. A
 * reference the operator picked over the suggestion is kept while it is still
 * fluorescence. Fewer than two fluorescence channels, or a pixel size that is
 * not a number over 0, is refused on the screen, so the types can be set right.
 * The image is shown beside it, every channel, to be stepped through.
 */
function ChannelScreen() {
	AlignTicked = newArray(ChannelsDetected);
	for (cs = 0; cs < ChannelsDetected; cs++) {
		csIs = CorrectableChannel(cs);
		//Drift correction alone aligns no channel
		if (csIs && DriftOnly == 0) AlignTicked[cs] = 1;
	}
	csSuggest = true;
	csRefuse = "";
	//The search range, opening on the settings' value
	RangeTyped = d2s(OffsetSearchRange, 0);
	csFirst = FluorescenceCount();
	if (csFirst < 2 && DriftOnly == 0) csRefuse = "Set at least two channels to Fluorescence: one to align, one as the reference";
	if (csFirst < 1 && DriftOnly == 1) csRefuse = DRIFT_NO_FLUORESCENCE;
	csPixel = "";
	csDone = false;
	csKeepRef = 0;
	while (!csDone) {
		if (csSuggest) {
			SampleReferencePairs();
			ChooseReferenceOne();
			SuggestedReference = ReferenceChannel;
			csSuggest = false;
			//A reference the operator picked over the suggestion stays, while it is fluorescence
			if (csKeepRef > 0) {
				csKeepBf = ChannelIsBrightfield(csKeepRef);
				if (csKeepBf == 0) ReferenceChannel = csKeepRef;
			}
		}
		if (Scripted == 1) {
			ScriptedChannelsOne();
			return;
		}
		setBatchMode(true);
		VisIndex = 0;
		OpenIndex(0);
		StyleForAppraisal();
		getDimensions(csW, csH, csC, csZ, csT);
		if (csC > 1) Stack.setDisplayMode("color");
		selectImage("Original Image");
		PreviewPark();
		setBatchMode(false);
		PlaceAppraisalImage();
		setTool("hand");
		RaiseImageWindow();
		csPixel = ChannelDialogOne(csRefuse, csPixel);
		close("*");
		setBatchMode(true);
		csRefuse = "";
		if (TypesChanged == 1) {
			csKeepRef = 0;
			if (ReferenceChannel != SuggestedReference) csKeepRef = ReferenceChannel;
			csSuggest = true;
		}
		csFluor = FluorescenceCount();
		if (csFluor < 2 && DriftOnly == 0) {
			csRefuse = "Set at least two channels to Fluorescence: one to align, one as the reference";
			continue;
		}
		if (csFluor < 1 && DriftOnly == 1) {
			csRefuse = DRIFT_NO_FLUORESCENCE;
			continue;
		}
		if (TypesChanged == 1) continue;
		/* A search range changed: refused unless the image's short side is over
		 * twice it, else taken, and the reference suggested again at it, the
		 * screen shown again with the new suggestion
		 */
		csRangeWhy = SearchRangeRefusal(RangeTyped);
		if (csRangeWhy != "") {
			csRefuse = csRangeWhy;
			continue;
		}
		csRange = parseInt(String.trim(RangeTyped));
		if (csRange != OffsetSearchRange) {
			csShort = minOf(RepWidth, RepHeight);
			if (csShort <= 2 * csRange) {
				csRefuse = "The largest search range for this image is " + d2s(floor((csShort - 1) / 2), 0) + " px";
				continue;
			}
			OffsetSearchRange = csRange;
			RangeWords = ", as set on the channel screen";
			csKeepRef = 0;
			if (ReferenceChannel != SuggestedReference) csKeepRef = ReferenceChannel;
			csSuggest = true;
			continue;
		}
		if (RepCalibrated == 0) {
			csPixelT = String.trim(csPixel);
			if (csPixelT != "" && FallbackPixelUm == 0) {
				csRefuse = "Enter the pixel calibration as a number over 0, such as 0.108, or leave it blank";
				continue;
			}
		}
		csRefBf = ChannelIsBrightfield(ReferenceChannel);
		if (csRefBf == 1) {
			csRefuse = "The reference channel must be fluorescence";
			continue;
		}
		csN = AlignedCount();
		if (csN < 1 && DriftOnly == 0) {
			csRefuse = "Check at least one fluorescence channel besides the reference";
			continue;
		}
		csDone = true;
	}
	SetCorrected();
}

//The ticked fluorescence channels other than the reference
function AlignedCount() {
	acN = 0;
	for (acI = 0; acI < ChannelsDetected; acI++) {
		if (AlignTicked[acI] != 1) continue;
		if ((acI + 1) == ReferenceChannel) continue;
		acBf = ChannelIsBrightfield(acI + 1);
		if (acBf == 1) continue;
		acN++;
	}
	return acN;
}

//CorrectedChannel from the ticks: fluorescence, ticked, not the reference
function SetCorrected() {
	for (sc = 0; sc < ChannelsDetected; sc++) {
		CorrectedChannel[sc] = 0;
		if (AlignTicked[sc] != 1) continue;
		if ((sc + 1) == ReferenceChannel) continue;
		scBf = ChannelIsBrightfield(sc + 1);
		if (scBf == 1) continue;
		CorrectedChannel[sc] = 1;
	}
	ReferenceByOperator = 0;
	if (ReferenceChannel != SuggestedReference) ReferenceByOperator = 1;
}

/* A TIME SERIES OF ONE CHANNEL: no channel screen, as there is no
 * channel to choose or align. Its one channel is the reference, and its drift
 * is corrected. The search range is the settings' or the harness's. An
 * uncalibrated image takes the harness's pixel calibration, else none
 */
function OneChannelSettings() {
	AlignTicked = newArray(ChannelsDetected);
	ReferenceChannel = 1;
	SuggestedReference = 1;
	ReferenceWhy = "the only channel";
	ReferenceShort = "the only channel";
	FallbackPixelUm = 0;
	if (RepCalibrated == 0) {
		ocPx = parseFloat(ScPixel);
		if (!isNaN(ocPx)) {
			if (ocPx > 0) FallbackPixelUm = ocPx;
		}
	}
	SetCorrected();
}

//The harness's ticks, reference and pixel size, in place of the screen's
function ScriptedChannelsOne() {
	if (ScAlign != "" && DriftOnly == 0) {
		scoV = split(ScAlign, ",");
		for (sco = 0; sco < ChannelsDetected; sco++) {
			if (sco >= scoV.length) continue;
			AlignTicked[sco] = 1;
			if (String.trim(scoV[sco]) == "0") AlignTicked[sco] = 0;
		}
	}
	scoRef = parseInt(ScReference);
	if (!isNaN(scoRef)) {
		if (scoRef >= 1 && scoRef <= ChannelsDetected) ReferenceChannel = scoRef;
	}
	scoBf = ChannelIsBrightfield(ReferenceChannel);
	if (scoBf == 1) Refuse("HARNESS: the reference is a brightfield channel");
	scoN = AlignedCount();
	if (scoN < 1 && DriftOnly == 0) Refuse("HARNESS: nothing ticked to align");
	FallbackPixelUm = 0;
	if (RepCalibrated == 0) {
		scoPx = parseFloat(ScPixel);
		if (!isNaN(scoPx)) {
			if (scoPx > 0) FallbackPixelUm = scoPx;
		}
	}
	SetCorrected();
}

/* The screen itself: a row per channel (its name, its type, Align), the
 * reference as a list with the line saying why it is suggested, the search
 * range (RangeTyped, as typed), and, for an uncalibrated image, the pixel size
 * in FluoroMAP's words. Non-blocking, so the
 * image beside it can be zoomed and stepped through. Returns the pixel size
 * as typed, so a screen shown again keeps it. Sets AlignTicked, ReferenceChannel,
 * BrightfieldChannels, TypesChanged and FallbackPixelUm.
 */
function ChannelDialogOne(cdoRefuse, cdoPixel) {
	TypesChanged = 0;
	cdoTypes = newArray("Fluorescence", "Brightfield");
	cdoWords = newArray(ChannelsDetected);
	for (cdo = 0; cdo < ChannelsDetected; cdo++) cdoWords[cdo] = ChannelWords(cdo + 1);
	cdoTitle = ProgramName;
	Dialog.createNonBlocking(cdoTitle);
	Dialog.addMessage(SrcName, 15, "Black");
	if (KindLine != "") Dialog.addMessage(KindLine, 13, "Black");
	//Drift correction alone: each channel's type, no Align, as every channel moves by the drift
	if (DriftOnly == 1) {
		Dialog.addMessage(DRIFT_ALL_MOVE, 13, "Black");
	} else {
		Dialog.addMessage("Uncheck any channels you do not want aligned", 13, "Black");
	}
	for (cdo = 0; cdo < ChannelsDetected; cdo++) {
		cdoBf = ChannelIsBrightfield(cdo + 1);
		Dialog.addChoice(cdoWords[cdo], cdoTypes, cdoTypes[cdoBf]);
		if (DriftOnly == 0) {
			Dialog.addToSameRow();
			cdoOn = false;
			if (AlignTicked[cdo] == 1) cdoOn = true;
			Dialog.addCheckbox("Align", cdoOn);
		}
	}
	if (DriftOnly == 0) Dialog.addMessage("Brightfield channels are never aligned", 12);
	Dialog.addChoice("Reference channel", cdoWords, cdoWords[ReferenceChannel - 1]);
	//The reason, short, on the screen: the record has ReferenceWhy whole
	cdoWhy = "Suggested: Channel " + d2s(SuggestedReference, 0) + " (" + ReferenceShort + ")";
	if (ReferenceAside != "") cdoWhy = cdoWhy + "\nNo clear match: " + ReferenceAside;
	Dialog.addMessage(cdoWhy, 12);
	Dialog.addString("Search range (px)", RangeTyped, 6);
	cdoRange = "The largest shift it can find. " + RANGE_INFO;
	Dialog.addMessage(cdoRange, 12);
	if (RepCalibrated == 0) {
		cdoMu = fromCharCode(181) + "m";
		Dialog.addMessage("The image is uncalibrated. Set the pixel calibration", 13, "#b00000");
		Dialog.addMessage("Sizes the structure check: 10 " + cdoMu + ", or " + d2s(TILE_MIN_PX, 0) + " px if left blank", 12);
		Dialog.addString("Pixel calibration (" + cdoMu + ")", cdoPixel, 10);
	}
	if (cdoRefuse != "") Dialog.addMessage(cdoRefuse, 13, "#b00000");
	PlaceTallOperatorDialog();
	RaiseDialog(cdoTitle);
	Dialog.show();
	cdoNewBf = ",";
	for (cdo = 0; cdo < ChannelsDetected; cdo++) {
		cdoGotType = Dialog.getChoice();
		cdoGot = false;
		if (DriftOnly == 0) cdoGot = Dialog.getCheckbox();
		if (cdoGotType == "Brightfield") cdoNewBf = cdoNewBf + d2s(cdo + 1, 0) + ",";
		AlignTicked[cdo] = 0;
		if (cdoGot) AlignTicked[cdo] = 1;
		//A channel made fluorescence here starts ticked, as one read so from the file does
		cdoWasBf = ChannelIsBrightfield(cdo + 1);
		if (cdoWasBf == 1 && cdoGotType == "Fluorescence" && DriftOnly == 0) AlignTicked[cdo] = 1;
	}
	cdoRefGot = Dialog.getChoice();
	for (cdo = 0; cdo < ChannelsDetected; cdo++) {
		if (cdoWords[cdo] == cdoRefGot) ReferenceChannel = cdo + 1;
	}
	RangeTyped = Dialog.getString();
	cdoPixelOut = "";
	FallbackPixelUm = 0;
	if (RepCalibrated == 0) {
		cdoPixelOut = Dialog.getString();
		cdoPx = parseFloat(cdoPixelOut);
		if (!isNaN(cdoPx)) {
			if (cdoPx > 0) FallbackPixelUm = cdoPx;
		}
	}
	if (cdoNewBf != BrightfieldChannels) {
		BrightfieldChannels = cdoNewBf;
		TypesChanged = 1;
	}
	return cdoPixelOut;
}

/* THE REFERENCE FROM ONE FIELD: what ChooseReference
 * does without the movement it cannot measure. A channel with no clear shift
 * against any other is set aside first, as ChooseReference does, unless fewer
 * than two would be left; then the channel whose weakest pair is the strongest
 * (PairQuality on the one field); then the lowest number. Sets
 * ReferenceChannel and ReferenceWhy, and the channel screen's ReferenceShort
 * and ReferenceAside.
 */
function ChooseReferenceOne() {
	croUse = newArray(ChannelsDetected);
	croUsed = 0;
	croAside = "";
	for (cro = 0; cro < ChannelsDetected; cro++) {
		croIs = CorrectableChannel(cro);
		if (!croIs) continue;
		croBestQ = 0;
		for (crt = 0; crt < ChannelsDetected; crt++) {
			if (crt == cro) continue;
			croIs2 = CorrectableChannel(crt);
			if (!croIs2) continue;
			croQ = PairQuality(cro, crt);
			if (croQ > croBestQ) croBestQ = croQ;
		}
		if (croBestQ >= ShiftCandidateMargin) {
			croUse[cro] = 1;
			croUsed++;
		} else {
			if (croAside != "") croAside = croAside + ", ";
			croAside = croAside + "Channel " + d2s(cro + 1, 0);
		}
	}
	croFell = 0;
	if (croUsed < 2) {
		croFell = 1;
		croAside = "";
		for (cro = 0; cro < ChannelsDetected; cro++) {
			croUse[cro] = 0;
			croIs = CorrectableChannel(cro);
			if (croIs) croUse[cro] = 1;
		}
	}
	croPick = -1;
	croBest = -1;
	for (cro = 0; cro < ChannelsDetected; cro++) {
		if (croUse[cro] != 1) continue;
		croW = 1e30;
		for (crt = 0; crt < ChannelsDetected; crt++) {
			if (crt == cro) continue;
			if (croUse[crt] != 1) continue;
			croQ = PairQuality(cro, crt);
			if (croQ < croW) croW = croQ;
		}
		if (croW > croBest) {
			croBest = croW;
			croPick = cro;
		}
	}
	if (croPick < 0) croPick = 0;
	ReferenceChannel = croPick + 1;
	/* In words a reader can take: one channel left has no pair, a margin at
	 * MARGIN_CAP means no second candidate at all, and with no clear pair the
	 * pick is the least unclear, not a strong one
	 */
	if (RefSampled < 1) {
		ReferenceWhy = "the first fluorescence channel. Nothing in the image could be measured to choose by";
		ReferenceShort = "no channel could be measured";
	} else if (croBest >= 1e29) {
		ReferenceWhy = "the only fluorescence channel that could be measured";
		ReferenceShort = ReferenceWhy;
	} else if (croFell == 1) {
		ReferenceWhy = "no channel has a clear shift against another in this image, so the one whose weakest match is least unclear, candidate margin " + d2s(croBest, 2);
		ReferenceShort = "no channel has a clear match";
	} else if (croBest >= MARGIN_CAP) {
		ReferenceWhy = "every match it has with another channel has one clear shift and no second candidate";
		ReferenceShort = "clear match with every channel";
	} else {
		ReferenceWhy = "its weakest match with any other channel is the strongest in this image, candidate margin " + d2s(croBest, 1);
		ReferenceShort = "strongest matches";
	}
	if (croAside != "") ReferenceWhy = ReferenceWhy + ". Set aside, no clear shift against any other channel: " + croAside;
	ReferenceAside = croAside;
}

///////////////////////////// the corrections window ///////////////////////////

/* Corrections window.js, evaluated with Options sheet.js, which it is built on,
 * loaded before any work as every window is
 */
function LoadCorrectionsWindow() {
	lcwPath = CaRoot + CORRECTIONS_REL;
	if (!File.exists(lcwPath)) Refuse(PLUGIN_NAME + "'s windows are missing:\n" + lcwPath + "\n \nInstall " + PLUGIN_NAME + " again.");
	CorrectionsSource = File.openAsString(lcwPath);
	lcwAnswer = CorrectionsCall("'' + typeof Corrections;");
	if (lcwAnswer != "object") Refuse(PLUGIN_NAME + "'s windows did not load on this ImageJ:\n" + lcwPath + "\n \n"
		+ "Its script engine answered [" + lcwAnswer + "] where object was expected.");
}

//One call on the corrections window: its answer, the run ended in words when the script fails
function CorrectionsCall(cwcCall) {
	cwcCode = OptionsSheetSource + "\n" + CorrectionsSource + "\n(function() { try { return " + cwcCall + " } catch (e) { return 'ERROR|' + e; } })();";
	cwcOut = eval("script", cwcCode);
	if (cwcOut == "") cwcOut = "ERROR|the window's script did not run";
	if (startsWith(cwcOut, "ERROR|")) Refuse("A " + PLUGIN_NAME + " window could not be shown:\n \n" + substring(cwcOut, 6));
	return cwcOut;
}

/* THE CORRECTIONS WINDOW: Channel alignment and Drift correction, either or both,
 * Channel alignment's Per-image offset or Deterministic offset under it,
 * asked once the image is chosen, greyed from its header (Corrections
 * window.js), one plane of it shown under the window. For the image at
 * cwPath, series cwSeries, named cwName on the window's title bar, the
 * representative image for many images. Into OffsetKind (random for Per-image
 * offset, apply for Deterministic offset), DriftOnly and DriftKept
 * (SetCorrections). Not for Calculate channel offset from beads, which
 * corrects nothing. The harness answers with corrections= (ScriptedCorrections),
 * and its pictures= folder gets the window as it answered it. Cancel, or the
 * window closed, ends the run and writes nothing
 */
function AskCorrectionsOf(cwPath, cwSeries, cwName) {
	DriftOnly = 0;
	DriftKept = 0;
	if (OffsetKind == "calculate") return;
	SeriesShape(cwPath, cwSeries);
	//A header that does not read: the harness's answers stand, for the refusal that opening it gives
	if (ShapeC < 1) {
		if (Scripted == 1) {
			ScriptedCorrections(0, 0);
			return;
		}
		Refuse("The image could not be opened:\n" + cwName + "\n \nBio-Formats cannot read it. Nothing was written.");
	}
	cwC = ShapeC;
	cwZ = ShapeZ;
	cwT = ShapeT;
	ReadLastOffsets();
	cwLast = "null";
	if (LoHas == 1) cwLast = "{when: " + JsQuote(LoWhen) + ", from: " + JsQuote(LoFrom) + "}";
	cwBatch = is("batch mode");
	setBatchMode(true);
	cwOpened = OpenPlane(cwPath, cwSeries, floor((cwZ - 1) / 2));
	cwHolds = CorrectionsHolds(cwPath, cwSeries, cwZ, cwT, cwOpened);
	//The window's info, its braces put on where it is called
	cwInfo = "title: " + JsQuote(PLUGIN_NAME) + ", name: " + JsQuote(cwName) + ", holds: " + JsQuote(cwHolds);
	cwInfo = cwInfo + ", channels: " + d2s(cwC, 0) + ", frames: " + d2s(cwT, 0) + ", last: " + cwLast;
	if (Scripted == 1) {
		close("*");
		ScriptedCorrections(cwC, cwT);
		if (ScPictures != "") {
			cwAt = CorrectionsAt(1 - DriftOnly, OffsetKind, 1 - DriftKept, cwT);
			cwPic = CorrectionsCall("'' + Corrections.picture({" + cwInfo + ", at: " + cwAt + ", refuse: '', scripted: ''}, " + JsQuote(ScPictures + CORRECTIONS_PICTURE) + ");");
		}
		if (cwBatch == 0) setBatchMode(false);
		return;
	}
	cwInfo = cwInfo + ", at: {channels: false, drift: false, offset: -1}, refuse: '', scripted: ''";
	//The window at the top, centered, and the plane under it, as FluoroMAP's channel table has its image
	cwSize = split(CorrectionsCall("'' + Corrections.size({" + cwInfo + "});"), ",");
	cwWhere = "";
	cwBelow = -1;
	if (cwSize.length == 6) {
		cwW = parseInt(cwSize[0]);
		cwH = parseInt(cwSize[1]);
		cwAx = parseInt(cwSize[2]);
		cwAy = parseInt(cwSize[3]);
		cwAw = parseInt(cwSize[4]);
		cwAh = parseInt(cwSize[5]);
		if (!isNaN(cwW + cwH + cwAx + cwAy + cwAw + cwAh)) {
			cwX = maxOf(cwAx, cwAx + round((cwAw - cwW) / 2));
			cwY = cwAy + round(screenHeight * 0.02);
			cwWhere = ", x: " + d2s(cwX, 0) + ", y: " + d2s(cwY, 0);
			cwBelow = cwY + cwH + 8;
			if (MainWindowH > 0) {
				if (cwBelow < MainWindowH + 8) cwBelow = MainWindowH + 8;
			}
			if (cwBelow > cwAy + cwAh * 0.5) cwBelow = round(cwAy + cwAh * 0.5);
		}
	}
	cwAnswer = CorrectionsCall("'' + Corrections.open({" + cwInfo + cwWhere + "});");
	if (cwAnswer == "OPEN") {
		if (cwOpened == "OK") {
			StyleForAppraisal();
			PreviewPark();
			setBatchMode(false);
			if (cwBelow >= 0) PlaceImageAt(cwAx, cwBelow, cwAw, cwAy + cwAh - cwBelow, 1);
			setTool("hand");
		}
		cwAnswer = CorrectionsCall("'' + Corrections.await();");
	}
	setBatchMode(true);
	close("*");
	if (cwBatch == 0) setBatchMode(false);
	if (cwAnswer == "HEADLESS") Refuse(PLUGIN_NAME + " needs a screen for its windows.");
	if (cwAnswer == "CLOSED") EndQuietly();
	cwLines = split(cwAnswer, "\n");
	cwButton = GetStoredParameter(cwLines, "button");
	if (cwButton != "Proceed") EndQuietly();
	//Each assigned first: a string a user function returns is not passed on where it stands
	cwGotAlign = GetStoredParameter(cwLines, "channels");
	cwGotDrift = GetStoredParameter(cwLines, "drift");
	cwGotKind = GetStoredParameter(cwLines, "offset");
	cwAlign = 0;
	if (cwGotAlign == "1") cwAlign = 1;
	cwDrift = 0;
	if (cwGotDrift == "1") cwDrift = 1;
	cwKind = "random";
	if (cwGotKind == "1") cwKind = "apply";
	//The window refuses Proceed without a correction ticked, or Channel alignment without its kind
	if (cwAlign == 0 && cwDrift == 0) EndQuietly();
	SetCorrections(cwAlign, cwKind, cwDrift, cwT);
}

/* The corrections chosen into the run's flags: Channel alignment's kind into
 * OffsetKind, random for Per-image offset or apply for Deterministic offset,
 * random for Drift correction alone (scAlign 0), which is a run of Per-image
 * offset with no channel aligned. DriftOnly 1 for Drift correction
 * alone. DriftKept 1 for a time series whose drift is not corrected, Channel
 * alignment alone
 */
function SetCorrections(scAlign, scKind, scDrift, scFrames) {
	OffsetKind = "random";
	if (scAlign == 1) OffsetKind = scKind;
	DriftOnly = 0;
	if (scAlign == 0) DriftOnly = 1;
	DriftKept = 0;
	if (scFrames > 1) {
		if (scDrift == 0) DriftKept = 1;
	}
}

/* THE HARNESS'S CORRECTIONS: corrections= channels, drift or both, Channel
 * alignment's kind from offset= (apply for Deterministic offset, else
 * Per-image offset). Without corrections=, offset= and drift= answer alone: offset= random or apply is Channel
 * alignment, a time series' drift corrected unless drift=keep, and a
 * time series of one channel in Per-image offset is its drift alone.
 * What the image does not allow is left to the refusals after it, in the
 * words they always had, but corrections= refuses at once
 */
function ScriptedCorrections(srcC, srcT) {
	srcKind = "random";
	if (ScOffset == "apply") srcKind = "apply";
	if (ScDrift != "" && ScDrift != "correct" && ScDrift != "keep") Refuse("HARNESS: drift takes correct or keep, not " + ScDrift);
	if (ScCorrections != "") {
		if (ScCorrections != "channels" && ScCorrections != "drift" && ScCorrections != "both") Refuse("HARNESS: corrections takes channels, drift or both, not " + ScCorrections);
		srcAlign = 0;
		if (ScCorrections != "drift") srcAlign = 1;
		srcDrift = 0;
		if (ScCorrections != "channels") srcDrift = 1;
		if (srcAlign == 1 && srcC < 2) Refuse("HARNESS: Channel alignment needs two channels or more");
		if (srcDrift == 1 && srcT < 2) Refuse("HARNESS: Drift correction needs a time series");
		SetCorrections(srcAlign, srcKind, srcDrift, srcT);
		return;
	}
	srcDrift = 0;
	if (srcT > 1 && ScDrift != "keep") srcDrift = 1;
	srcAlign = 1;
	//A time series of one channel: its drift alone, whatever drift= says
	if (srcC < 2 && srcT > 1 && srcKind == "random") {
		srcAlign = 0;
		srcDrift = 1;
	}
	SetCorrections(srcAlign, srcKind, srcDrift, srcT);
}

//The window's choices as a JavaScript object, as the harness answered them, for its picture
function CorrectionsAt(caAlign, caKind, caDrift, caFrames) {
	caOffset = "-1";
	if (caAlign == 1) {
		caOffset = "0";
		if (caKind == "apply") caOffset = "1";
	}
	caDriftOn = 0;
	if (caFrames > 1) caDriftOn = caDrift;
	caOut = "{channels: " + JsBool(caAlign) + ", drift: " + JsBool(caDriftOn) + ", offset: " + caOffset + "}";
	return caOut;
}

function JsBool(jbV) {
	if (jbV == 1) return "true";
	return "false";
}

/* WHAT THE FILE HOLDS, over the window's choices: "Time series, 120
 * frames 3.68 s apart", from the header's counts, the z step and the frame
 * interval, the read-back lines' words (StackWords, SeriesWords,
 * StackSeriesWords). "" for a flat image, which has nothing to read back. The
 * interval is the plane's (OpenPlane, chOpened "OK"), which Bio-Formats
 * calibrates from the whole file
 */
function CorrectionsHolds(chPath, chSeries, chZ, chT, chOpened) {
	chMu = fromCharCode(181) + "m";
	ZStepUm = 0;
	if (chZ > 1) ZStepUm = ZStepMicrons(chPath, chSeries);
	FrameIntervalS = 0;
	FrameStepWords = "";
	if (chT > 1 && chOpened == "OK") FrameIntervalS = FrameIntervalSeconds();
	if (chT > 1 && chOpened == "OK") FrameStepWords = FrameIntervalWords();
	chKind = StackWords(chZ, chMu);
	if (chT > 1) {
		chKind = SeriesWords(chT);
		if (chZ > 1) chKind = StackSeriesWords(chZ, chT, chMu);
	}
	return chKind;
}

/* ONE PLANE of an image, every channel, never the whole: slice opZ (from 0) of
 * frame 1, read alone by Bio-Formats, for the corrections window to show. Shown
 * as OpenSeries shows an image, so hidden in batch mode. "OK" or "ERROR|why"
 */
function OpenPlane(opPath, opSeries, opZ) {
	opOld = call("java.lang.System.setProperty", "channel.alignment.open.path", opPath);
	opOld = call("java.lang.System.setProperty", "channel.alignment.open.series", d2s(opSeries, 0));
	opOld = call("java.lang.System.setProperty", "channel.alignment.open.z", d2s(opZ, 0));
	opBefore = nImages;
	opCode = "" + ZipOnceCode() + "(function() {\n"
		+ "var r = 'ERROR|nothing opened';\n"
		+ "var zo = zipOnce(Packages.java.lang.System.getProperty('channel.alignment.open.path'));\n"
		+ "try {\n"
		+ "  var sp = Packages.java.lang.System;\n"
		+ "  var IO = Packages.loci.plugins['in'].ImporterOptions;\n"
		+ "  var o = new IO();\n"
		+ "  o.setId(zo.id);\n"
		+ "  o.setQuiet(true); o.setVirtual(false); o.setSplitChannels(false);\n"
		+ "  o.setSplitFocalPlanes(false); o.setSplitTimepoints(false);\n"
		+ "  o.setStackFormat(IO.VIEW_HYPERSTACK); o.setStackOrder(IO.ORDER_XYCZT);\n"
		+ "  o.setColorMode(IO.COLOR_MODE_DEFAULT); o.setAutoscale(true);\n"
		+ "  o.setOpenAllSeries(false); o.setConcatenate(false); o.setGroupFiles(false);\n"
		+ "  var s = parseInt(String(sp.getProperty('channel.alignment.open.series')), 10);\n"
		+ "  var z = parseInt(String(sp.getProperty('channel.alignment.open.z')), 10);\n"
		+ "  o.clearSeries(); o.setSeriesOn(s, true);\n"
		+ "  o.setSpecifyRanges(true);\n"
		+ "  o.setZBegin(s, z); o.setZEnd(s, z); o.setZStep(s, 1);\n"
		+ "  o.setTBegin(s, 0); o.setTEnd(s, 0); o.setTStep(s, 1);\n"
		+ "  var imps = Packages.loci.plugins.BF.openImagePlus(o);\n"
		+ "  if (imps == null || imps.length < 1) throw 'Bio-Formats returned no image';\n"
		+ "  zipAsZip(imps[0], zo);\n"
		+ "  imps[0].show();\n"
		+ "  r = 'OK';\n"
		+ "} catch (e) { zo.failed = true; r = 'ERROR|' + e; } finally { zipDone(zo); }\n"
		+ "return r;\n"
		+ "})();";
	opOut = eval("script", opCode);
	if (opOut == "") opOut = "ERROR|the opening script did not run";
	if (opOut == "OK") {
		if (nImages <= opBefore) opOut = "ERROR|no image came back";
	}
	//An ImageJ TIFF's own frame interval, which Bio-Formats loses
	if (opOut == "OK") KeepStatedInterval(opPath);
	if (opOut == "OK") CompositeIfPlain();
	return opOut;
}

//////////////////////////////// the measurement ///////////////////////////////

/* Every aligned channel against the reference, by Setup's AssessImage: the
 * structure check, then both kinds of match. Then, per channel measured, the
 * regions the pictures show (RegionCentres), from the same windows.
 */
function MeasureImage() {
	close("*");
	//A time series stays open beside its frame 1 for its drift, unless its drift is not corrected. Calculate offset measures frame 1 alone
	KeepSeries = 0;
	if (OffsetKind == "random") {
		if (DriftKept != 1) KeepSeries = 1;
	}
	OpenIndex(0);
	KeepSeries = 0;
	if (OpenFailed == 1) Refuse("The image could not be opened again:\n" + SrcName + "\n \n" + OpenError);
	RecUsable[0] = 1;
	RecAssessed[0] = 1;
	AssessImage(0);
	RegX = newArray(ChannelsDetected * REGION_MAX);
	RegY = newArray(ChannelsDetected * REGION_MAX);
	RegN = newArray(ChannelsDetected);
	for (mi = 0; mi < ChannelsDetected; mi++) {
		if (CorrectedChannel[mi] != 1) continue;
		miTitle = "Channel" + d2s(mi + 1, 0);
		if (!isOpen(miTitle)) continue;
		RegionCentres(mi, miTitle, RecTileSize[0]);
	}
	//A time series: its reference channel's frame 1 gated, then the drift, the reference channel's frames matched to its frame 1
	if (SeriesRun == 1) RecFrames[0] = SeriesFrames;
	if (SeriesRun == 1 && OffsetKind == "random") {
		miHead = "Channel alignment\n" + SrcName + ", " + d2s(SeriesFrames, 0) + " frames";
		miWhy = SeriesReferenceWhy(0);
		if (miWhy == "") {
			if (isOpen("_TSeries")) {
				miWhy = DriftSeries(0, "_TSeries", miHead);
			} else {
				SeriesAllocate(SeriesFrames);
			}
		}
		CloseLogWindow();
		if (miWhy != "") {
			close("*");
			miNext = "Choose another reference channel.";
			if (OneChannelSeries == 1) miNext = "Its drift cannot be measured.";
			Refuse("The reference channel has too little structure on frame 1 to measure drift:\n" + SrcName + "\n \n" + miNext + " Nothing was written.");
		}
		DriftRow[0] = DriftPack();
		RecFrames[0] = DriftT;
	}
	close("*");
}

/* EACH FRAME'S CHANNELS: once the kind of match is
 * chosen, the series opened again beside its frame 1 and every other frame's
 * channels matched to the reference channel of that frame (SeriesChannels),
 * kept with the drift. Before the result screen, which says how many frames
 * took another frame's answer
 */
function MatchFrames() {
	close("*");
	mfOk = DriftUnpack(DriftRow[0]);
	if (mfOk != 1) Refuse("The image's drift could not be read back:\n" + SrcName + "\n \nNothing was written.");
	KeepSeries = 1;
	OpenIndex(0);
	KeepSeries = 0;
	if (OpenFailed == 1) Refuse("The image could not be opened again:\n" + SrcName + "\n \n" + OpenError);
	if (isOpen("Original Image")) close("Original Image");
	selectImage("_TSeries");
	getDimensions(mfW, mfH, mfC, mfZ, mfT);
	if (mfT != DriftT) Refuse("The image changed after it was measured:\n" + SrcName + "\n \nNothing was written.");
	mfHead = "Channel alignment\n" + SrcName + ", " + d2s(DriftT, 0) + " frames";
	SeriesChannels(0, "_TSeries", mfHead, 0);
	CloseLogWindow();
	DriftRow[0] = DriftPack();
	close("*");
}

/* THE REGIONS A CHANNEL IS SHOWN IN: the tile where its structure is
 * densest, then the densest tile in each quadrant of the field, so the match
 * is seen across the frame and not at one spot. Four or five: a quadrant
 * whose densest tile is the first is not shown twice. Structure as
 * StructureScore measures it, the band between the two Gaussians, outside the
 * margin the blurs see the edge in. Into RegX, RegY (each tile's top left)
 * and RegN, at slots c * REGION_MAX + k.
 */
function RegionCentres(rcC, rcTitle, rcTile) {
	selectImage(rcTitle);
	run("Select None");
	run("Duplicate...", "title=_rc1");
	run("32-bit");
	run("Duplicate...", "title=_rc2");
	run("Gaussian Blur...", "sigma=" + STRUCTURE_SIGMA_LARGE);
	selectImage("_rc1");
	run("Gaussian Blur...", "sigma=" + STRUCTURE_SIGMA_SMALL);
	imageCalculator("Subtract", "_rc1", "_rc2");
	close("_rc2");
	selectImage("_rc1");
	rcW = getWidth();
	rcH = getHeight();
	rcM = round(3 * STRUCTURE_SIGMA_LARGE);
	rcT = rcTile;
	if (rcT > rcW - 2 * rcM) rcT = rcW - 2 * rcM;
	if (rcT > rcH - 2 * rcM) rcT = rcH - 2 * rcM;
	//The densest tile overall, then in each quadrant by its centre
	rcBest = newArray(-1, -1, -1, -1, -1);
	rcBx = newArray(0, 0, 0, 0, 0);
	rcBy = newArray(0, 0, 0, 0, 0);
	if (rcT > 0) {
		for (rcy = rcM; rcy + rcT <= rcH - rcM; rcy = rcy + rcT) {
			for (rcx = rcM; rcx + rcT <= rcW - rcM; rcx = rcx + rcT) {
				makeRectangle(rcx, rcy, rcT, rcT);
				getRawStatistics(rcN, rcMean, rcMin, rcMax, rcSd);
				rcV = rcSd * rcSd;
				rcQ = 1;
				if (rcx + rcT / 2 >= rcW / 2) rcQ = rcQ + 1;
				if (rcy + rcT / 2 >= rcH / 2) rcQ = rcQ + 2;
				if (rcV > rcBest[0]) {
					rcBest[0] = rcV;
					rcBx[0] = rcx;
					rcBy[0] = rcy;
				}
				if (rcV > rcBest[rcQ]) {
					rcBest[rcQ] = rcV;
					rcBx[rcQ] = rcx;
					rcBy[rcQ] = rcy;
				}
			}
		}
	}
	close("_rc1");
	rcK = 0;
	for (rcI = 0; rcI < 5; rcI++) {
		if (rcBest[rcI] < 0) continue;
		if (rcI > 0) {
			if (rcBx[rcI] == rcBx[0]) {
				if (rcBy[rcI] == rcBy[0]) continue;
			}
		}
		RegX[rcC * REGION_MAX + rcK] = rcBx[rcI];
		RegY[rcC * REGION_MAX + rcK] = rcBy[rcI];
		rcK++;
	}
	RegN[rcC] = rcK;
}

/* The reference and one channel, opened again as two windows, _ct_ref and
 * _ct_tgt, as Setup's BuildChoiceTiles opens them, with the display range each
 * is shown at in every picture of this channel: the pipeline's stretch, read on
 * the unshifted densest region (Setup reads it on the unshifted crop). And the
 * region side: Setup's choice tile, three structure tiles, 240 to 600 px.
 */
function OpenPair(opC) {
	if (isOpen("Original Image")) close("Original Image");
	if (isOpen("_ct_ref")) close("_ct_ref");
	if (isOpen("_ct_tgt")) close("_ct_tgt");
	OpenIndex(0);
	getDimensions(opW, opH, opCh, opZ, opT);
	selectImage("Original Image");
	run("Select None");
	run("Duplicate...", "title=_ct_ref duplicate channels=" + ActualChannel(ReferenceChannel));
	selectImage("Original Image");
	run("Select None");
	run("Duplicate...", "title=_ct_tgt duplicate channels=" + ActualChannel(opC + 1));
	close("Original Image");
	RegSide = 3 * RecTileSize[0];
	if (RegSide < CHOICE_MIN_PX) RegSide = CHOICE_MIN_PX;
	if (RegSide > CHOICE_MAX_PX) RegSide = CHOICE_MAX_PX;
	if (RegSide > minOf(opW, opH)) RegSide = minOf(opW, opH);
	opX = RegionX(opC, 0);
	opY = RegionY(opC, 0);
	selectImage("_ct_ref");
	makeRectangle(opX, opY, RegSide, RegSide);
	autoBrightnessContrast();
	getMinAndMax(TileRefMin, TileRefMax);
	run("Select None");
	selectImage("_ct_tgt");
	makeRectangle(opX, opY, RegSide, RegSide);
	autoBrightnessContrast();
	getMinAndMax(TileTgtMin, TileTgtMax);
	run("Select None");
}

//A region's picture's top left, centred on its structure tile and kept inside the field
function RegionX(rxC, rxK) {
	selectImage("_ct_ref");
	rxW = getWidth();
	rxX = round(RegX[rxC * REGION_MAX + rxK] + RecTileSize[0] / 2 - RegSide / 2);
	if (rxX > rxW - RegSide) rxX = rxW - RegSide;
	if (rxX < 0) rxX = 0;
	return rxX;
}

function RegionY(ryC, ryK) {
	selectImage("_ct_ref");
	ryH = getHeight();
	ryY = round(RegY[ryC * REGION_MAX + ryK] + RecTileSize[0] / 2 - RegSide / 2);
	if (ryY > ryH - RegSide) ryY = ryH - RegSide;
	if (ryY < 0) ryY = 0;
	return ryY;
}

/* One channel's regions with the channel moved by (dx, dy): the IDs of
 * Setup's ChoiceTile pictures, reference green, channel magenta, gamma 0.5,
 * the display ranges OpenPair read. _ct_ref and _ct_tgt must be open.
 */
function RegionTiles(rtC, rtDx, rtDy) {
	rtN = RegN[rtC];
	rtOut = newArray(rtN);
	for (rtK = 0; rtK < rtN; rtK++) {
		rtX = RegionX(rtC, rtK);
		rtY = RegionY(rtC, rtK);
		rtOut[rtK] = ChoiceTile("_ct_ref", "_ct_tgt", rtDx, rtDy, rtX, rtY, RegSide, TileRefMin, TileRefMax, TileTgtMin, TileTgtMax);
	}
	return rtOut;
}

function ChoiceTile(refT, tgtT, dx, dy, x, y, side, rmin, rmax, tmin, tmax) {
	selectImage(tgtT);
	run("Select None");
	run("Duplicate...", "title=_ct_m");
	run("Grays");
	run("Translate...", "x=" + d2s(dx, 0) + " y=" + d2s(dy, 0) + " interpolation=None");
	makeRectangle(x, y, side, side);
	run("Crop");
	setMinAndMax(tmin, tmax);
	run("8-bit");
	//Gamma is scoped by a selection [rulebook]; Crop leaves none, and this says so
	run("Select None");
	run("Gamma...", "value=0.5");
	selectImage(refT);
	makeRectangle(x, y, side, side);
	run("Duplicate...", "title=_ct_r");
	run("Grays");
	setMinAndMax(rmin, rmax);
	run("8-bit");
	run("Select None");
	run("Gamma...", "value=0.5");
	run("Merge Channels...", "c2=_ct_r c6=_ct_m create");
	ctComp = getImageID();
	run("RGB Color");
	ctOut = getImageID();
	//Converted in place on some versions, as a new image on others
	if (ctOut != ctComp) {
		selectImage(ctComp);
		close();
	}
	selectImage(refT);
	run("Select None");
	return ctOut;
}

////////////////////////////////// the choice ///////////////////////////////////

/* Per aligned channel, in channel order: the kind of match. When the maximum
 * and minimum land within 1.5 px of each other the answer does not depend on
 * the choice, and the maximum is taken without asking, as Setup does. A
 * channel that failed the structure check has nothing to choose between.
 */
function ChooseKinds() {
	for (ck = 0; ck < ChannelsDetected; ck++) {
		ChannelMode[ck] = "";
		ChannelAsked[ck] = 0;
		if (CorrectedChannel[ck] != 1) continue;
		ckSlot = ck;
		if (RecGate[ckSlot] != "") continue;
		ckDiffer = ChoiceCandidate(0, ck);
		if (!ckDiffer) {
			ChannelMode[ck] = "bright";
			continue;
		}
		ChannelAsked[ck] = 1;
		ChannelMode[ck] = AskKind(ck);
	}
}

/* THE CHOICE FOR ONE CHANNEL: Alignment choice.js with three rows, the
 * regions as acquired, at the maximum, at the minimum, nothing pre-selected
 * (no number from one field separates right from wrong, so the pictures
 * decide). Flicker swaps a shifted row with the row as acquired twice a second.
 * Enter takes neither while nothing is selected. Closing the window ends the
 * program and writes nothing. Returns "bright", "gaps" or "none".
 */
function AskKind(akC) {
	setBatchMode(true);
	close("*");
	OpenPair(akC);
	akSlot = akC;
	akRaw = RegionTiles(akC, 0, 0);
	akMax = RegionTiles(akC, RecBx[akSlot], RecBy[akSlot]);
	akMin = RegionTiles(akC, RecGx[akSlot], RecGy[akSlot]);
	close("_ct_ref");
	close("_ct_tgt");
	akN = akRaw.length;
	akSt0 = newArray(akN);
	akSt1 = newArray(akN);
	akSt2 = newArray(akN);
	for (akK = 0; akK < akN; akK++) {
		akSt0[akK] = "x 0, y 0 px";
		akSt1[akK] = "x " + d2s(RecBx[akSlot], 0) + ", y " + d2s(RecBy[akSlot], 0) + " px";
		akSt2[akK] = "x " + d2s(RecGx[akSlot], 0) + ", y " + d2s(RecGy[akSlot], 0) + " px";
	}
	akApart = KindsApartSlot(akSlot);
	akRow1 = ROW_BRIGHT + KindWarning(RecBm[akSlot], RecBe[akSlot], akApart);
	akRow2 = ROW_GAPS + KindWarning(RecGm[akSlot], RecGe[akSlot], akApart);
	akNote = "Choose the match that best aligns the channels";
	akWords = ChannelWords(akC + 1);
	akRefWords = ChannelWords(ReferenceChannel);
	akHead = akWords + " aligned onto " + akRefWords;
	akSpec = "{title: " + AcQuote(akHead) + ", heading: \"\", note: " + AcQuote(akNote) + ", reason: \"\"";
	akSpec = akSpec + ", rows: [" + AcQuote(ROW_ACQUIRED) + ", " + AcQuote(akRow1) + ", " + AcQuote(akRow2) + "]";
	akSpec = akSpec + ", tiles: [" + AcNumbers(akRaw) + ", " + AcNumbers(akMax) + ", " + AcNumbers(akMin) + "]";
	akSpec = akSpec + ", alt: [[], " + AcNumbers(akRaw) + ", " + AcNumbers(akRaw) + "]";
	akSpec = akSpec + ", altStamp: " + AcQuote(ROW_ACQUIRED);
	akSpec = akSpec + ", stamps: [" + AcStrings(akSt0) + ", " + AcStrings(akSt1) + ", " + AcStrings(akSt2) + "]";
	akSpec = akSpec + ", selectable: [1, 2], preselect: -1, recommend: 1";
	akSpec = akSpec + ", buttons: [" + AcQuote(BTN_CHOOSE) + ", " + AcQuote(BTN_NEITHER) + ", " + AcQuote(BTN_FLICKER) + "], viewFrom: 2, flicker: 2";
	akSpec = akSpec + ", scripted: \"\"}";
	if (Scripted == 1) {
		if (ScPictures != "") {
			akPic = ScPictures + "Choice channel " + d2s(akC + 1, 0) + ".png";
			akSaved = AlignmentChoiceCall("'' + AlignmentChoice.savePicture(" + akSpec + ", " + AcQuote(akPic) + ", 1920, 1040, -1);");
			if (akSaved != "OK") Refuse("HARNESS: the choice window's picture was not saved:\n" + akSaved);
		}
		akReply = ScriptedKindReply();
	} else {
		akReply = AlignmentChoiceCall("'' + AlignmentChoice.show(" + akSpec + ");");
	}
	close("*");
	if (akReply == "HEADLESS") Refuse("The alignment choice needs a screen.");
	if (startsWith(akReply, "ERROR|")) Refuse("The alignment choice could not be shown:\n" + akReply);
	akRow = "";
	akButton = "";
	akLines = split(akReply, "\n");
	for (akL = 0; akL < akLines.length; akL++) {
		akOne = replace(akLines[akL], "\r", "");
		if (startsWith(akOne, "row=")) akRow = substring(akOne, 4);
		if (startsWith(akOne, "button=")) akButton = substring(akOne, 7);
	}
	if (akButton == "CLOSED") EndQuietly();
	if (akButton == BTN_NEITHER) return "none";
	if (akButton == BTN_CHOOSE) {
		if (akRow == "1") return "bright";
		if (akRow == "2") return "gaps";
	}
	Refuse("The alignment choice gave an answer this program does not recognise:\n" + akReply);
}

//A row label's warning: two likely shifts, the edge of the search, or both kinds clear in different places
function KindWarning(kwM, kwEdge, kwApart) {
	if (kwEdge == 1) return "   " + CAPTION_EDGE;
	if (kwM < ShiftCandidateMargin) return "   " + CAPTION_MULTIPLE;
	if (kwApart == 1) return "   " + CAPTION_KINDS;
	return "";
}

//The harness's next choice, as the window would answer it
function ScriptedKindReply() {
	skList = split(ScChoice, ",");
	if (ScChoiceAt >= skList.length) Refuse("HARNESS: no scripted choice left");
	skMode = String.trim(skList[ScChoiceAt]);
	ScChoiceAt++;
	if (skMode == "bright") return "row=1\nbutton=" + BTN_CHOOSE;
	if (skMode == "gaps") return "row=2\nbutton=" + BTN_CHOOSE;
	if (skMode == "none") return "row=-1\nbutton=" + BTN_NEITHER;
	if (skMode == "close") return "row=-1\nbutton=CLOSED";
	Refuse("HARNESS: choice " + skMode + " is not bright, gaps, none or close");
}

/////////////////////////////// the result screen ///////////////////////////////

/* THE RESULT, the operator's last look: the whole field as a composite,
 * as acquired beside as it will be saved, and a row per aligned channel, its
 * regions at the shift it would be given, flickering against the regions as
 * acquired. Per channel Align or Do not align, pre-set as Setup's review
 * pre-sets: Align for one clear shift off the edge, Do not align for two
 * likely shifts or both kinds clear in different places (KindsApart), and
 * only Do not align for a shift at the edge, a channel
 * the structure check failed, or one given neither alignment. The picture
 * as saved follows the answers, its crop the largest shift applied. Save
 * aligned image writes, Cancel or the window closed writes nothing.
 */
function ResultScreen() {
	setBatchMode(true);
	close("*");
	rsRows = newArray(0);
	for (rs = 0; rs < ChannelsDetected; rs++) {
		if (CorrectedChannel[rs] == 1) rsRows = Array.concat(rsRows, rs);
	}
	rsN = rsRows.length;
	rsLabels = newArray(rsN);
	rsNotes = newArray(rsN);
	rsMarks = newArray(rsN);
	rsFixed = newArray(rsN);
	rsDx = newArray(rsN);
	rsDy = newArray(rsN);
	rsSubX = newArray(rsN);
	rsSubY = newArray(rsN);
	rsTiles = "";
	rsAlt = "";
	rsStamps = "";
	for (rs = 0; rs < rsN; rs++) {
		rsC = rsRows[rs];
		rsSlot = rsC;
		rsMode = ChannelMode[rsC];
		rsGate = RecGate[rsSlot];
		rsX = 0;
		rsY = 0;
		rsM = 0;
		rsE = 0;
		rsSx = 0;
		rsSy = 0;
		if (rsGate == "") {
			if (rsMode == "gaps") {
				rsX = RecGx[rsSlot];
				rsY = RecGy[rsSlot];
				rsM = RecGm[rsSlot];
				rsE = RecGe[rsSlot];
				rsSx = RecGsx[rsSlot];
				rsSy = RecGsy[rsSlot];
			}
			if (rsMode == "bright") {
				rsX = RecBx[rsSlot];
				rsY = RecBy[rsSlot];
				rsM = RecBm[rsSlot];
				rsE = RecBe[rsSlot];
				rsSx = RecBsx[rsSlot];
				rsSy = RecBsy[rsSlot];
			}
		}
		rsMarks[rs] = 2;
		rsFixed[rs] = 1;
		rsWords = ChannelWords(rsC + 1);
		if (rsGate != "") {
			rsNotes[rs] = rsGate + ", not aligned";
		} else if (rsMode == "none") {
			rsNotes[rs] = "Neither alignment chosen";
		} else {
			rsFixed[rs] = rsE;
			if (rsE == 0) {
				if (rsM >= ShiftCandidateMargin) rsMarks[rs] = 0;
			}
			if (KindsApartSlot(rsSlot) == 1) rsMarks[rs] = 2;
			rsNotes[rs] = ResultNumbers(rsC, rsMode, rsX, rsY, rsSx, rsSy, rsM, rsE);
		}
		rsLabels[rs] = rsWords;
		if (rsMode == "bright") rsLabels[rs] = rsWords + ", maximum correlation";
		if (rsMode == "gaps") rsLabels[rs] = rsWords + ", minimum correlation";
		if (rsE == 1) {
			rsX = 0;
			rsY = 0;
		}
		rsDx[rs] = rsX;
		rsDy[rs] = rsY;
		rsSubX[rs] = rsSx;
		rsSubY[rs] = rsSy;
		if (rsE == 1) {
			rsSubX[rs] = 0;
			rsSubY[rs] = 0;
		}
		//The regions: those the channel was measured in, or the reference's
		//densest tile's for a channel with none
		if (RegN[rsC] < 1) {
			RegN[rsC] = 1;
			RegX[rsC * REGION_MAX] = round(RepWidth / 2 - RecTileSize[0] / 2);
			RegY[rsC * REGION_MAX] = round(RepHeight / 2 - RecTileSize[0] / 2);
		}
		OpenPair(rsC);
		rsShift = RegionTiles(rsC, rsX, rsY);
		rsRaw = RegionTiles(rsC, 0, 0);
		close("_ct_ref");
		close("_ct_tgt");
		rsSt = newArray(rsShift.length);
		for (rsK = 0; rsK < rsShift.length; rsK++) {
			rsSt[rsK] = "x " + d2s(rsX, 0) + ", y " + d2s(rsY, 0) + " px";
		}
		if (rs > 0) {
			rsTiles = rsTiles + ", ";
			rsAlt = rsAlt + ", ";
			rsStamps = rsStamps + ", ";
		}
		rsTiles = rsTiles + AcNumbers(rsShift);
		rsAlt = rsAlt + AcNumbers(rsRaw);
		rsStamps = rsStamps + AcStrings(rsSt);
	}
	//The whole field, a picture per fluorescence channel, as acquired and moved
	rsField = FieldLayers(rsRows, rsDx, rsDy, FieldCrop(rsRows, rsDx, rsDy, rsSubX, rsSubY));
	rsNote = "Click a channel's pictures to choose Align or Do not align";
	if (StackRun == 1) rsNote = rsNote + "\n" + SliceMeasuredWords(0);
	if (SeriesRun == 1) rsNote = rsNote + "\n" + SeriesMeasuredWords(0);
	//The spec's fields without its braces: two specs are made from it
	rsBase = "title: " + AcQuote(ProgramName + ": " + SrcName) + ", heading: \"\", mode: \"result\", note: " + AcQuote(rsNote) + ", reason: \"\"";
	rsBase = rsBase + ", field: " + rsField;
	rsBase = rsBase + ", rows: " + AcStrings(rsLabels) + ", rowNotes: " + AcStrings(rsNotes);
	rsBase = rsBase + ", tiles: [" + rsTiles + "], alt: [" + rsAlt + "], altStamp: " + AcQuote(ROW_ACQUIRED);
	rsBase = rsBase + ", stamps: [" + rsStamps + "]";
	rsBase = rsBase + ", fixed: " + AcNumbers(rsFixed);
	rsBase = rsBase + ", markLabels: [" + AcQuote(MARK_ALIGN) + ", \"\", " + AcQuote(MARK_NOT_ALIGN) + "]";
	rsBase = rsBase + ", buttons: [" + AcQuote(BTN_SAVE) + ", " + AcQuote(BTN_CANCEL) + ", " + AcQuote(BTN_FLICKER) + "], viewFrom: 2, flicker: 2";
	rsSpec = "{" + rsBase + ", marks: " + AcNumbers(rsMarks) + ", scripted: \"\"}";
	if (Scripted == 1) {
		if (ScPictures != "") {
			rsPic = ScPictures + "Result.png";
			rsSaved = AlignmentChoiceCall("'' + AlignmentChoice.savePicture(" + rsSpec + ", " + AcQuote(rsPic) + ", 1920, 1040, -1);");
			if (rsSaved != "OK") Refuse("HARNESS: the result window's picture was not saved:\n" + rsSaved);
		}
		rsReply = ScriptedResultReply(rsMarks, rsFixed);
	} else {
		rsReply = AlignmentChoiceCall("'' + AlignmentChoice.show(" + rsSpec + ");");
	}
	if (rsReply == "HEADLESS") Refuse("The result screen needs a screen.");
	if (startsWith(rsReply, "ERROR|")) Refuse("The result screen could not be shown:\n" + rsReply);
	rsGot = "";
	rsButton = "";
	rsLines = split(rsReply, "\n");
	for (rsL = 0; rsL < rsLines.length; rsL++) {
		rsOne = replace(rsLines[rsL], "\r", "");
		if (startsWith(rsOne, "marks=")) rsGot = substring(rsOne, 6);
		if (startsWith(rsOne, "button=")) rsButton = substring(rsOne, 7);
	}
	if (rsButton == "CLOSED" || rsButton == BTN_CANCEL) EndQuietly();
	if (rsButton != BTN_SAVE) Refuse("The result screen gave an answer this program does not recognise:\n" + rsReply);
	rsGotV = split(rsGot, ",");
	if (rsGotV.length != rsN) Refuse("The result screen returned " + d2s(rsGotV.length, 0) + " answers for " + d2s(rsN, 0) + " channels:\n" + rsReply);
	for (rs = 0; rs < rsN; rs++) {
		rsC = rsRows[rs];
		rsV = parseInt(rsGotV[rs]);
		rsMarks[rs] = 2;
		if (rsV == 0) {
			if (rsFixed[rs] != 1) rsMarks[rs] = 0;
		}
		RecReview[rsC] = "unshifted";
		ChannelAnswer[rsC] = 0;
		if (rsMarks[rs] == 0) {
			RecReview[rsC] = "";
			ChannelAnswer[rsC] = 1;
		}
	}
	FillChosen(0);
	ComputeCrop();
	FillMoves();
	//One image's words for what Setup words for many
	for (rs = 0; rs < ChannelsDetected; rs++) {
		if (RecReason[rs] == "Recommended") RecReason[rs] = REASON_ALIGNED;
		if (RecReason[rs] == REASON_UNSHIFTED) RecReason[rs] = REASON_NOT_ALIGNED;
	}
	//The report: the same window with the answers given, every picture still open
	rsReportSpec = "{" + rsBase + ", marks: " + AcNumbers(rsMarks) + ", scripted: \"\"}";
	ReportSaved = AlignmentChoiceCall("'' + AlignmentChoice.savePicture(" + rsReportSpec + ", " + AcQuote(ReportPath) + ", 1920, 1040, -1);");
	//Scripted: the report's crop line as text, for the checks to set beside the crop written
	if (Scripted == 1) {
		if (ScPictures != "") File.saveString(AlignmentChoiceCall("'' + AlignmentChoice.cropWords(AlignmentChoice.cropOf(" + rsReportSpec + ", 0, 0));"), ScPictures + "Result crop.txt");
	}
	close("*");
}

/* The short numbers under a channel's name: the shift applied, the sub-pixel
 * estimate, one clear shift or two. The structure scores are in the record
 */
function ResultNumbers(rnC, rnMode, rnX, rnY, rnSx, rnSy, rnM, rnE) {
	rnOut = "Shift x " + d2s(rnX, 0) + ", y " + d2s(rnY, 0) + " px (sub-pixel " + d2s(rnSx, 2) + ", " + d2s(rnSy, 2) + ")";
	if (rnE == 1) {
		rnOut = CAPTION_EDGE;
	} else if (rnM < ShiftCandidateMargin) {
		rnOut = rnOut + ", two likely shifts";
	} else if (KindsApartSlot(rnC) == 1) {
		rnOut = rnOut + ", " + toLowerCase(CAPTION_KINDS);
	} else {
		rnOut = rnOut + ", one clear shift";
	}
	return rnOut;
}

/* The whole field for the result screen's top pair, as a spec: per
 * fluorescence channel a picture as acquired and one moved by the shift its
 * row would apply, in the channel's own colour, the pipeline's stretch on the
 * whole field, gamma 0.5, shrunk to at most FIELD_PX on the long side. The
 * window adds them up per pixel as a composite does, from the moved picture
 * where the row's answer is Align, and crops the sum as the image is cropped
 * (flCrop, FieldCrop). Brightfield is left out: added in it washes the rest
 * out.
 */
function FieldLayers(flRows, flDx, flDy, flCrop) {
	flMax = 900;
	OpenIndex(0);
	getDimensions(flW, flH, flC, flZ, flT);
	flS = minOf(1, flMax / maxOf(flW, flH));
	flSw = round(flW * flS);
	flSh = round(flH * flS);
	flAcq = newArray(0);
	flAli = newArray(0);
	flRow = newArray(0);
	flShX = newArray(0);
	flShY = newArray(0);
	//Each fluorescence channel in its own colour: the file's, unless two
	//share one or one is grey, when the composite's own order stands for all
	flLut = newArray(ChannelsDetected);
	flSeen = "|";
	flOwn = 1;
	for (fl = 0; fl < ChannelsDetected; fl++) {
		flLut[fl] = "";
		flBf = ChannelIsBrightfield(fl + 1);
		if (flBf == 1) continue;
		Stack.setChannel(ActualChannel(fl + 1));
		getLut(flR8, flG8, flB8);
		flCol = d2s(flR8[255], 0) + "," + d2s(flG8[255], 0) + "," + d2s(flB8[255], 0);
		if (indexOf(flSeen, "|" + flCol + "|") >= 0) flOwn = 0;
		if (flR8[255] == flG8[255]) {
			if (flG8[255] == flB8[255]) flOwn = 0;
		}
		flSeen = flSeen + flCol + "|";
	}
	if (flOwn == 0) {
		flNames = newArray("Red", "Green", "Blue", "Cyan", "Magenta", "Yellow");
		flAt = 0;
		for (fl = 0; fl < ChannelsDetected; fl++) {
			flBf = ChannelIsBrightfield(fl + 1);
			if (flBf == 1) continue;
			flLut[fl] = flNames[flAt % flNames.length];
			flAt++;
		}
	}
	for (fl = 0; fl < ChannelsDetected; fl++) {
		flBf = ChannelIsBrightfield(fl + 1);
		if (flBf == 1) continue;
		flR = -1;
		for (flK = 0; flK < flRows.length; flK++) {
			if (flRows[flK] == fl) flR = flK;
		}
		flX = 0;
		flY = 0;
		if (flR >= 0) {
			flX = flDx[flR];
			flY = flDy[flR];
		}
		flA = FieldLayer(fl, 0, 0, flSw, flSh, flLut[fl]);
		flB = flA;
		if (flR >= 0) flB = FieldLayer(fl, flX, flY, flSw, flSh, flLut[fl]);
		flAcq = Array.concat(flAcq, flA);
		flAli = Array.concat(flAli, flB);
		flRow = Array.concat(flRow, flR);
		flShX = Array.concat(flShX, flX);
		flShY = Array.concat(flShY, flY);
	}
	close("Original Image");
	flOut = "{acquired: " + AcNumbers(flAcq) + ", aligned: " + AcNumbers(flAli) + ", row: " + AcNumbers(flRow);
	flOut = flOut + ", dx: " + AcNumbers(flShX) + ", dy: " + AcNumbers(flShY) + ", scale: " + d2s(flS, 9);
	//Calculate offset writes no image, so its picture is not captioned as saved
	flSaved = "As it will be saved";
	if (OffsetKind == "calculate") flSaved = "Moved as marked";
	flOut = flOut + ", captions: [" + AcQuote("As acquired") + ", " + AcQuote(flSaved) + "], crop: " + flCrop + "}";
	return flOut;
}

/* The crop under the picture as saved, a spec the window works the
 * crop written out from as the marks change: what is cropped with no row
 * aligned (base) and what each row crops when marked Align (rows), each from
 * the left, right, top and bottom, and 1 when a move is part of a pixel, so
 * Align to decimal's 2 px are added as the image is cropped. A flat image or
 * z stack by its largest shift on both sides (FillMoves), a series by every
 * frame's moves, its drift's and its channels' (SeriesMoves)
 */
function FieldCrop(fqRows, fqDx, fqDy, fqSx, fqSy) {
	fqSeries = 0;
	if (SeriesRun == 1) {
		if (DriftRow[0] != "") {
			fqOk = DriftUnpack(DriftRow[0]);
			if (fqOk == 1) fqSeries = 1;
		}
	}
	fqBase = "[0, 0, 0, 0, 0]";
	if (fqSeries == 1) fqBase = SeriesExtent(0, ReferenceChannel - 1, 0);
	fqOut = "";
	for (fq = 0; fq < fqRows.length; fq++) {
		fqC = fqRows[fq];
		if (fqSeries == 1) {
			fqRow = fqBase;
			if (ChanRole[fqC] == ROLE_MATCHED) fqRow = SeriesExtent(0, fqC, 1);
		} else {
			fqX = abs(fqDx[fq]);
			fqY = abs(fqDy[fq]);
			fqE = 0;
			if (Sampling == "subpixel") {
				fqX = abs(round(fqSx[fq] * 1000) / 1000);
				fqY = abs(round(fqSy[fq] * 1000) / 1000);
				if (fqX != round(fqX) || fqY != round(fqY)) fqE = 1;
			}
			fqRow = "[" + d2s(fqX, 3) + ", " + d2s(fqX, 3) + ", " + d2s(fqY, 3) + ", " + d2s(fqY, 3) + ", " + d2s(fqE, 0) + "]";
		}
		if (fqOut != "") fqOut = fqOut + ", ";
		fqOut = fqOut + fqRow;
	}
	fqOut = "{base: " + fqBase + ", rows: [" + fqOut + "], series: " + d2s(fqSeries, 0) + "}";
	return fqOut;
}

//One channel of the whole field as an RGB picture in its colour, moved by (dx, dy)
function FieldLayer(fyC, fyDx, fyDy, fyW, fyH, fyLut) {
	selectImage("Original Image");
	run("Select None");
	run("Duplicate...", "title=_fl duplicate channels=" + ActualChannel(fyC + 1));
	if (fyLut != "") run(fyLut);
	/* The stretch read before the move, so both pictures of a channel share it.
	 * The range only: the 0.5 gamma goes on the pixels below, once, and the
	 * colour table stays straight for the RGB step
	 */
	autoBrightnessRangeFor(0);
	if (fyDx != 0 || fyDy != 0) run("Translate...", "x=" + d2s(fyDx, 0) + " y=" + d2s(fyDy, 0) + " interpolation=None");
	run("Select None");
	//8-bit conversion applies the range to deeper pixels, and an 8-bit picture has it applied here
	if (bitDepth() == 8) {
		getMinAndMax(fyLo, fyHi);
		if (fyLo != 0 || fyHi != 255) run("Apply LUT");
	} else {
		run("8-bit");
	}
	run("Gamma...", "value=0.5");
	run("RGB Color");
	run("Size...", "width=" + d2s(fyW, 0) + " height=" + d2s(fyH, 0) + " average interpolation=Bilinear");
	rename("_fl_" + d2s(fyC + 1, 0) + "_" + d2s(fyDx, 0) + "_" + d2s(fyDy, 0));
	fyOut = getImageID();
	return fyOut;
}

//The harness's answers on the result screen, or the pre-sets
function ScriptedResultReply(srrMarks, srrFixed) {
	srrV = newArray(0);
	if (ScResult != "") srrV = split(ScResult, ",");
	srrOut = "";
	for (srr = 0; srr < srrMarks.length; srr++) {
		srrM = srrMarks[srr];
		if (srr < srrV.length) {
			srrW = String.trim(srrV[srr]);
			if (srrW == "align") {
				srrM = 0;
			} else if (srrW == "not") {
				srrM = 2;
			} else if (srrW != "preset") {
				Refuse("HARNESS: result takes align, not or preset per channel, not " + srrW);
			}
		}
		if (srrFixed[srr] == 1) srrM = 2;
		if (srr > 0) srrOut = srrOut + ",";
		srrOut = srrOut + d2s(srrM, 0);
	}
	srrButton = BTN_SAVE;
	if (ScSave == "cancel") {
		srrButton = BTN_CANCEL;
	} else if (ScSave != "" && ScSave != "save") {
		Refuse("HARNESS: save takes save or cancel, not " + ScSave);
	}
	return "marks=" + srrOut + "\nbutton=" + srrButton;
}

///////////////////////////////// the output ////////////////////////////////////

/* The output's place, beside the image, never over it: Random
 * and Apply offset write Aligned <its name>/ holding the aligned image under
 * the image's own name, and Calculate offset writes Offsets <its name>/, which
 * holds no image. In either, the details folder holds what the program says
 * about the run. The result screen's picture waits in the temporary folder
 * until writing begins. An image inside this plugin's own output is refused.
 * A harness's output= stands in for the folder
 */
function NameOutputs() {
	noDir = SlashFolder(File.getDirectory(SrcPath));
	noOwn = OwnOutputAbove(noDir);
	if (noOwn == 1) Refuse("This image was made by " + PLUGIN_NAME + ":\n" + SrcPath + "\n \nChoose the original image. Nothing was written.");
	noPrefix = CLONE_PREFIX;
	if (OffsetKind == "calculate") noPrefix = OFFSETS_PREFIX;
	OutDir = noDir + noPrefix + SrcBase + "/";
	if (ScOutput != "") OutDir = ScOutput;
	DetailsDir = OutDir + DETAILS_FOLDER + "/";
	AlignedPath = OutDir + SrcBase + ".tif";
	RecordPath = DetailsDir + RECORD_FILE;
	LogPath = DetailsDir + LOG_FILE;
	ReportPath = "" + SlashFolder(getDirectory("temp")) + PLUGIN_NAME + " " + REPORT_FILE;
	SourceWords = SrcName;
}

/* THE OUTPUTS, per kind of offset. The aligned image (not for Calculate
 * offset): opened again, each aligned channel moved by its shift (MoveChannel:
 * whole pixels, never resampled, or in Sub-pixel resampled to the sub-pixel
 * shift), cropped by the largest shift moved, rounded up, from both
 * sides, each channel labelled by its name, and saved as an ImageJ TIFF with
 * the Info it opened with and SHOC's properties (SaveAligned). Calibration and
 * channel colours come with the file. Then the log (not for Apply offset, which measured
 * nothing) and the plot, the shifts, Calculate offset's offsets (kept as the
 * last calculated too), the summary and the record
 */
function SaveOutputs() {
	setBatchMode(true);
	close("*");
	UndoLetGo();
	MakeFolders(DetailsDir);
	SummarizeShifts();
	SavedOffsets();
	if (OffsetKind != "calculate") {
		//The memory again, now to move and save it
		soSkip = OpenRefusal(SrcPath, SrcSeries, 0);
		if (soSkip != "") Refuse("The image could not be opened again to save it:\n" + SrcName + "\n \n" + soSkip + "\n \nThe aligned image was not written.");
		soOut = OpenSeries(SrcPath, SrcSeries);
		//Its ZIP's TIFF let go before it is moved and saved, unless the image is read from it a plane at a time
		if (OpenedFrames != 1) ZipLetGo();
		if (soOut != "OK") Refuse("The image could not be opened again to save it:\n" + SrcName + "\n \n" + substring(soOut, 6) + "\n \nThe aligned image was not written.");
		soInfo = OpenedInfo(SrcPath);
		CompositeIfPlain();
		rename("Aligned");
		//Each channel's plane in this image, before Apply offset's drift reads it below: Apply offset measured nothing, so OpenIndex never set them
		SetChannelPositions();
		getDimensions(soW, soH, soC, soZ, soT);
		RecSlices[0] = soZ;
		/* A time series. Apply offset matches its drift now, on the
		 * reference channel, as it measured nothing before. Then each plane's
		 * move, its frame's drift and its channel's match added, and the
		 * series' own crop
		 */
		soSeries = 0;
		if (soT > 1) soSeries = 1;
		if (soSeries == 1) {
			DeleteIfExists(DetailsDir + FRAME_DRIFT_FILE);
			if (OffsetKind == "apply") {
				soHead = "Channel alignment\n" + SrcName + ", " + d2s(soT, 0) + " frames";
				soWhy = DriftSeries(0, "Aligned", soHead);
				CloseLogWindow();
				if (soWhy != "") Refuse("The reference channel has too little structure on frame 1 to measure drift:\n" + SrcName + "\n \nThe aligned image was not written.");
				DriftRow[0] = DriftPack();
				RecFrames[0] = DriftT;
			}
			soOk = DriftUnpack(DriftRow[0]);
			if (soOk != 1 || DriftT != soT) Refuse("The image changed after it was measured:\n" + SrcName + "\n \nThe aligned image was not written.");
			SeriesMoves(0);
			soSmall = SeriesCropRefusal(0, soW, soH);
			if (soSmall != "") Refuse("The image could not be aligned:\n" + SrcName + "\n \n" + soSmall + ".\n \nThe aligned image was not written.");
		}
		soMovedCh = newArray(ChannelsDetected);
		soMoveText = newArray(ChannelsDetected * soT);
		soLabels = newArray(ChannelsDetected);
		//Every slice of a z stack, and every frame of a time series, labelled and moved alike (stages 1 and 2)
		for (soTi = 1; soTi <= soT; soTi++) {
			for (soCh = 0; soCh < ChannelsDetected; soCh++) {
				soLabel = ChannelNames[soCh];
				if (soLabel == "") soLabel = "Channel " + d2s(soCh + 1, 0);
				soDx = MoveX[soCh];
				soDy = MoveY[soCh];
				if (soSeries == 1) {
					soDx = SeriesMoveX[soCh * soT + soTi - 1];
					soDy = SeriesMoveY[soCh * soT + soTi - 1];
				}
				soMoves = 1;
				if (soDx == 0) {
					if (soDy == 0) soMoves = 0;
				}
				if (soMoves == 1) soMovedCh[soCh] = 1;
				soLabels[soCh] = soLabel;
				soMoveText[soCh * soT + soTi - 1] = "";
				if (soMoves == 1) soMoveText[soCh * soT + soTi - 1] = MoveOptions(soDx, soDy);
				//Read a plane at a time, each plane is moved as it is written (FramesImage)
				if (OpenedFrames == 1) continue;
				for (soZi = 1; soZi <= soZ; soZi++) {
					if (soC > 1 || soT > 1) Stack.setPosition(soCh + 1, soZi, soTi);
					setMetadata("Label", soLabel);
					if (soMoves == 1) MoveChannel(soDx, soDy);
				}
			}
		}
		for (soCh = 0; soCh < ChannelsDetected; soCh++) ChannelsMoved = ChannelsMoved + soMovedCh[soCh];
		if (OpenedFrames == 1) {
			//The series' own crop, else the largest shift's from both sides, as below
			soBox = newArray(0, 0, soW, soH);
			if (soSeries == 1) soBox = newArray(RecCropL[0], RecCropT[0], soW - RecCropL[0] - RecCropR[0], soH - RecCropT[0] - RecCropB[0]);
			if (soSeries != 1 && (CropX > 0 || CropY > 0)) soBox = newArray(CropX, CropY, soW - 2 * CropX, soH - 2 * CropY);
			soBuilt = FramesImage(SrcPath, SrcSeries, soMoveText, soLabels, soBox[0], soBox[1], soBox[2], soBox[3]);
			if (soBuilt != "OK") Refuse("The image could not be written:\n" + SrcName + "\n \n" + substring(soBuilt, 6) + "\n \nThe aligned image was not written.");
			//Each frame's moves are in the details folder, not in the image
			if (soSeries == 1) Property.set(PROPERTY_FRAME_DRIFT, DETAILS_FOLDER + "/" + FRAME_DRIFT_FILE);
		} else {
			if (soC > 1 || soT > 1) Stack.setPosition(1, 1, 1);
			if (soSeries == 1) {
				if (RecCropL[0] + RecCropR[0] + RecCropT[0] + RecCropB[0] > 0) {
					makeRectangle(RecCropL[0], RecCropT[0], soW - RecCropL[0] - RecCropR[0], soH - RecCropT[0] - RecCropB[0]);
					run("Crop");
					run("Select None");
				}
				//Each frame's moves are in the details folder, not in the image
				Property.set(PROPERTY_FRAME_DRIFT, DETAILS_FOLDER + "/" + FRAME_DRIFT_FILE);
			} else if (CropX > 0 || CropY > 0) {
				makeRectangle(CropX, CropY, soW - 2 * CropX, soH - 2 * CropY);
				run("Crop");
				run("Select None");
			}
		}
		SaveAligned(0, soInfo, AlignedPath);
		close("*");
		if (soSeries == 1) WriteFrameDrift(File.getName(SrcPath), SrcSeries, 0);
		DeleteIfExists(DetailsDir + SAMPLING_FILE);
		if (Sampling == "subpixel") SamplingVerdict(SrcPath, SrcSeries, File.getName(SrcPath), 0);
		soRel = substring(AlignedPath, lengthOf(OutDir));
		NoteWritten(soRel);
	}
	PlotSaved = "";
	if (OffsetKind == "apply") SavePlot();
	if (OffsetKind != "apply") {
		DeleteIfExists(LogPath);
		File.append(LOG_HEADER, LogPath);
		WriteAssessmentRows(0);
		SavePlot();
		//The result screen's picture, from the temporary folder
		if (ReportSaved == "OK") {
			soCopy = File.copy(ReportPath, DetailsDir + REPORT_FILE);
			DeleteIfExists(ReportPath);
		}
	}
	WriteShiftsOne();
	//Offsets only when a channel was aligned: else an Apply offset would move nothing and say it aligned
	if (OffsetKind == "calculate") {
		if (AnyAligned() == 1) {
			WriteOffsetsFile();
			SaveLastOffsets();
		}
	}
	WriteSummary();
	if (OffsetKind == "apply") {
		WriteRecordApplyOne();
		return;
	}
	WriteRecordOne();
}

/* THE SHIFTS, a row per channel, as Align many images writes them: the file,
 * the series, its modified date, the shift moved, the leftover sub-pixel
 * offset and the reason. A shift moves the channel: +x right, +y down.
 * Calculate offset writes no image, so its rows are the shifts measured
 */
function WriteShiftsOne() {
	wsoDate = CsvField(ModifiedWhen(SrcPath));
	wsoFile = CsvField(File.getName(SrcPath));
	wsoOut = SHIFTS_HEADER;
	if (StackRun == 1) wsoOut = wsoOut + SHIFTS_Z_COLUMNS;
	if (SeriesRun == 1) wsoOut = wsoOut + SHIFTS_T_COLUMNS;
	wsoOut = wsoOut + "\n";
	for (wso = 0; wso < ChannelsDetected; wso++) {
		wsoOut = wsoOut + wsoFile + "," + d2s(SrcSeries + 1, 0) + "," + wsoDate + "," + d2s(wso + 1, 0) + "," + ShiftsColumns(wso) + "," + CsvField(RecReason[wso]) + StackColumns(0) + SeriesColumns(0) + "\n";
	}
	File.saveString(wsoOut, DetailsDir + SHIFTS_FILE);
}

/* Apply offset's record: the image, the offsets and where they came from, the
 * crop, the time on the 12-hour clock, the version and the citation
 */
function WriteRecordApplyOne() {
	waStamp = TimeStamp();
	waOut = PLUGIN_NAME + " - " + ProgramName + "\n";
	waOut = waOut + "Version " + ProgramVersion + BuildWords() + "\n";
	waOut = waOut + "Started " + TimeShown(StartedAt) + ", finished " + TimeShown(waStamp) + "\n\n";
	waOut = waOut + "Image: " + SrcPath + "\n";
	if (SrcSeriesCount > 1) waOut = waOut + "Series: " + d2s(SrcSeries + 1, 0) + " of " + d2s(SrcSeriesCount, 0) + "\n";
	waOut = waOut + "Modified: " + ModifiedWhen(SrcPath) + "\n";
	waOut = waOut + "Size: " + d2s(RepWidth, 0) + " x " + d2s(RepHeight, 0) + " px, " + d2s(ChannelsDetected, 0) + " channels\n";
	waOut = waOut + StackRecordOne();
	waOut = waOut + SeriesRecordOne();
	waOut = waOut + "Saved as: " + AlignedPath + "\n";
	waOut = waOut + "\n" + SamplingWords();
	waOut = waOut + "\nOffsets, " + TransFrom + ". A shift moves the channel: +x right, +y down\n";
	for (wa = 0; wa < ChannelsDetected; wa++) {
		waLine = "  " + ChannelWords(wa + 1) + ": x " + ShiftText(TransX[wa]) + ", y " + ShiftText(TransY[wa]) + " px";
		if ((wa + 1) == ReferenceChannel) waLine = waLine + ", the reference";
		if ((wa + 1) != ReferenceChannel) waLine = waLine + LeftoverWords(wa);
		waOut = waOut + waLine + "\n";
	}
	waOut = waOut + "  " + WARN_SAME + "\n";
	//A time series's crop is its own, in its lines above
	if (SeriesRun != 1) waOut = waOut + "\nCrop: " + d2s(CropX, 0) + " px from the left and right, " + d2s(CropY, 0) + " px from the top and bottom, the largest offset" + RoundedWords() + "\n";
	waOut = waOut + "The shifts are in " + SHIFTS_FILE + "\n";
	waOut = waOut + ApplyPlotWords();
	waOut = waOut + WrittenWords();
	waOut = waOut + "\nPlease cite both papers:\n  " + CITATION + "\n";
	File.saveString(waOut, RecordPath);
}

/* THE RECORD, the one document a person reads: the source and its modified
 * date, the settings, the reference and how it was chosen, per channel the kind
 * of match, both kinds' measurements, what was applied and why, the crop, the
 * time on the 12-hour clock, the version and the citation.
 */
function WriteRecordOne() {
	woStamp = TimeStamp();
	woNow = TimeShown(woStamp);
	woStart = TimeShown(StartedAt);
	woOut = PLUGIN_NAME + " - " + ProgramName + "\n";
	woOut = woOut + "Version " + ProgramVersion + BuildWords() + "\n";
	woOut = woOut + "Started " + woStart + ", finished " + woNow + "\n\n";
	woOut = woOut + "Image: " + SrcPath + "\n";
	if (SrcSeriesCount > 1) woOut = woOut + "Series: " + d2s(SrcSeries + 1, 0) + " of " + d2s(SrcSeriesCount, 0) + "\n";
	woDate = ModifiedWhen(SrcPath);
	woOut = woOut + "Modified: " + woDate + "\n";
	woOut = woOut + "Size: " + d2s(RepWidth, 0) + " x " + d2s(RepHeight, 0) + " px, " + d2s(ChannelsDetected, 0) + " channels\n";
	woOut = woOut + StackRecordOne();
	woOut = woOut + SeriesRecordOne();
	if (OffsetKind == "calculate") {
		woOut = woOut + "No image is written: Calculate channel offset from beads saves the offsets alone, in " + OutDir + "\n";
	} else {
		woOut = woOut + "Saved as: " + AlignedPath + "\n";
	}
	woOut = woOut + "\n" + SamplingWords();
	woOut = woOut + "\nSettings (from " + SettingsFrom + ")\n";
	//The settings in Program settings' words, each away from its default followed by it
	woOut = woOut + SettingLine("Search range", OffsetSearchRange, " px", SEARCH_RANGE_DEFAULT, RangeWords);
	woOut = woOut + SettingLine("High-pass filter", BackgroundFlattening, " px", HIGH_PASS_DEFAULT, "");
	woOut = woOut + SettingLine("Candidate margin", ShiftCandidateMargin, "", MARGIN_DEFAULT, "");
	woOut = woOut + SettingLine("Structure score cutoff", STRUCTURE_MIN, "", CUTOFF_DEFAULT, "");
	if (RepCalibrated == 1) {
		woOut = woOut + "  Pixel calibration: " + d2s(RepPixelUm, 5) + " um, from the file\n";
	} else if (FallbackPixelUm > 0) {
		woOut = woOut + "  Pixel calibration: " + d2s(FallbackPixelUm, 5) + " um, entered. The aligned image keeps the calibration it came with\n";
	} else {
		woOut = woOut + "  Pixel calibration: none. The structure tile is its smallest, " + d2s(TILE_MIN_PX, 0) + " px\n";
	}
	woOut = woOut + "  Structure tile: " + d2s(RecTileSize[0], 0) + " px\n";
	woOut = woOut + "\nChannels\n";
	for (wo = 0; wo < ChannelsDetected; wo++) {
		woType = "fluorescence";
		woBf = ChannelIsBrightfield(wo + 1);
		if (woBf == 1) woType = "brightfield, never aligned";
		woWords = ChannelWords(wo + 1);
		woOut = woOut + "  " + woWords + ": " + woType + "\n";
	}
	woOut = woOut + "\nReference: Channel " + d2s(ReferenceChannel, 0) + "\n";
	woCutoff = SettingNumber(STRUCTURE_MIN);
	if (ReferenceByOperator == 1) {
		woOut = woOut + "  Chosen by the operator. Channel " + d2s(SuggestedReference, 0) + " was suggested: " + ReferenceWhy + "\n";
	} else {
		woOut = woOut + "  Suggested and kept: " + ReferenceWhy + "\n";
	}
	woOut = woOut + "  Structure score " + d2s(RecScore[ReferenceChannel - 1], 1) + "\n";
	for (wo = 0; wo < ChannelsDetected; wo++) {
		if (CorrectedChannel[wo] != 1) continue;
		woOut = woOut + "\nChannel " + d2s(wo + 1, 0) + " aligned onto Channel " + d2s(ReferenceChannel, 0) + "\n";
		woOut = woOut + "  Structure score " + d2s(RecScore[wo], 1) + " (cutoff " + woCutoff + ")\n";
		if (RecGate[wo] != "") {
			woOut = woOut + "  Not measured: " + RecGate[wo] + "\n";
		} else {
			woOut = woOut + "  Maximum correlation: x " + d2s(RecBx[wo], 0) + ", y " + d2s(RecBy[wo], 0) + " px (sub-pixel " + d2s(RecBsx[wo], 3) + ", " + d2s(RecBsy[wo], 3) + "), strength " + d2s(RecBq[wo], 2) + ", candidate margin " + d2s(RecBm[wo], 3) + EdgeWords(RecBe[wo]) + "\n";
			woOut = woOut + "  Minimum correlation: x " + d2s(RecGx[wo], 0) + ", y " + d2s(RecGy[wo], 0) + " px (sub-pixel " + d2s(RecGsx[wo], 3) + ", " + d2s(RecGsy[wo], 3) + "), depth " + d2s(RecGq[wo], 2) + ", candidate margin " + d2s(RecGm[wo], 3) + EdgeWords(RecGe[wo]) + "\n";
			if (KindsApartSlot(wo) == 1) woOut = woOut + "  Both kinds of match are clear, in different places, so neither is a real alignment: pre-set to Do not align\n";
			woMode = ModeWordsOne(ChannelMode[wo]);
			if (ChannelAsked[wo] == 1) {
				woOut = woOut + "  Kind of match: " + woMode + ", chosen by the operator from the pictures\n";
			} else {
				woOut = woOut + "  Kind of match: " + woMode + ", not asked: the two kinds agree within 1.5 px\n";
			}
		}
		woAns = "Do not align";
		if (ChannelAnswer[wo] == 1) woAns = "Align";
		woOut = woOut + "  Answer on the result screen: " + woAns + "\n";
		//A time series: frame 1's move, as each frame moves by its own. Calculate measures frame 1 alone
		woFrame = "";
		if (SeriesRun == 1) {
			woFrame = " on frame 1, every frame's move in " + FRAME_DRIFT_FILE;
			if (OffsetKind == "calculate") woFrame = " on frame 1";
		}
		woOut = woOut + "  Applied: x " + ShiftText(MoveX[wo]) + ", y " + ShiftText(MoveY[wo]) + " px" + woFrame + ". " + RecReason[wo] + LeftoverWords(wo) + "\n";
	}
	if (OffsetKind == "calculate") {
		if (OffsetsWritten != 1) woOut = woOut + "\nNo offsets saved: no channel was aligned\n";
	}
	if (OffsetsWritten == 1) {
		woOut = woOut + "\nOffsets saved, in " + OFFSETS_FILE + " in " + OutDir + "\n";
		for (wo = 0; wo < ChannelsDetected; wo++) {
			woOut = woOut + "  " + ChannelWords(wo + 1) + ": x " + d2s(SaveX[wo], 0) + ", y " + d2s(SaveY[wo], 0) + " px, " + toLowerCase(SaveRole[wo]) + "\n";
		}
		if (LastOffsetsSaved != "") {
			woOut = woOut + "  Kept as the last calculated offsets, for Deterministic offset, in " + LastOffsetsSaved + "\n";
		} else {
			woOut = woOut + "  They could not be kept as the last calculated offsets: choose this folder in Deterministic offset\n";
		}
		woOut = woOut + "  " + WARN_SAME + "\n";
	}
	if (OffsetKind == "random") {
		if (SeriesRun != 1) woOut = woOut + "\nCrop: " + d2s(CropX, 0) + " px from the left and right, " + d2s(CropY, 0) + " px from the top and bottom, the largest shift applied" + RoundedWords() + "\n";
		woOut = woOut + WrittenWords();
	}
	woOut = woOut + "A shift moves the channel: +x right, +y down\n";
	//A time series of one channel, and Drift correction alone, show no result screen
	if (OneChannelSeries != 1 && DriftOnly != 1) {
		woOut = woOut + "The result screen as it was answered: " + REPORT_FILE + "\n";
		if (ReportSaved != "OK") woOut = woOut + "  It could not be saved: " + ReportSaved + "\n";
	}
	if (PlotSaved == "OK") woOut = woOut + "The offsets plot, as it was shown before anything was written: " + PLOT_FILE + "\n";
	if (PlotSaved != "OK") {
		if (PlotSaved != "") woOut = woOut + "The offsets plot could not be saved: " + PlotSaved + "\n";
	}
	woOut = woOut + "The shifts: " + SHIFTS_FILE + ", and the summary: " + SUMMARY_FILE + "\n";
	//A series' log is its frame 1's, each frame's drift and match in Frame drift.csv
	if (SeriesRun == 1) {
		woOut = woOut + "Every measurement of frame 1: " + LOG_FILE + "\n";
		if (OffsetKind == "random") woOut = woOut + "Each frame's drift and match: " + FRAME_DRIFT_FILE + "\n";
	} else {
		woOut = woOut + "Every measurement: " + LOG_FILE + "\n";
	}
	woOut = woOut + "\nPlease cite both papers:\n  " + CITATION + "\n";
	File.saveString(woOut, RecordPath);
}

//", at the edge of the search" for an edge flag
function EdgeWords(ewE) {
	if (ewE == 1) return ", at the edge of the search";
	return "";
}

//The kind of match in words
function ModeWordsOne(mwoM) {
	if (mwoM == "bright") return ROW_BRIGHT;
	if (mwoM == "gaps") return ROW_GAPS;
	if (mwoM == "none") return "neither, the operator's answer";
	return "not chosen";
}

//The window that ends the run, naming what was written. A harness gets its words in its said file
function EndWindow() {
	ZipLetGo();
	ewTitle = "Channel alignment finished";
	//Both corrections on a time series: the title says both. Whether the drift was clear enough to move is in the notes
	if (SeriesFrames > 1 && DriftKept == 0 && DriftOnly == 0 && OffsetKind != "calculate") ewTitle = "Channel alignment and drift correction finished";
	ewBody = SrcName + " aligned to " + ChannelWords(ReferenceChannel) + " and saved as\n" + AlignedPath;
	if (ChannelsMoved == 0) ewBody = "No channel was moved. " + SrcName + " is saved as\n" + AlignedPath;
	ewDetails = "Details saved in\n" + DetailsDir;
	ewNotes = ewDetails;
	//Drift correction alone: the drift corrected, every channel moved by it
	if (DriftOnly == 1) {
		ewTitle = "Drift correction finished";
		ewBody = SrcName + " corrected for drift and saved as\n" + AlignedPath;
		if (ChannelsMoved == 0) ewBody = "No drift was found in " + SrcName + ". It is saved as\n" + AlignedPath;
		if (ChannelsDetected > 1) ewNotes = "All channels moved with " + ChannelWords(ReferenceChannel) + "'s drift\n" + ewDetails;
		if (ChannelsMoved == 0) ewNotes = ewDetails;
	}
	if (OffsetKind == "apply") {
		ewBody = SrcName + " moved by the offsets and saved as\n" + AlignedPath;
		if (ChannelsMoved == 0) ewBody = "Every offset is 0, so no channel was moved. " + SrcName + " is saved as\n" + AlignedPath;
	}
	if (OffsetKind == "calculate") {
		ewTitle = "Offsets saved";
		ewBody = "The offsets of " + SrcName + " are saved as " + OFFSETS_FILE + " in\n" + OutDir;
		ewNotes = WARN_SAME;
		if (LastOffsetsSaved != "") ewNotes = ewNotes + "\nKept as the last calculated offsets";
		ewNotes = ewNotes + "\n" + ewDetails;
		if (OffsetsWritten != 1) {
			ewTitle = "No offsets saved";
			ewBody = "No channel of " + SrcName + " was aligned";
			ewNotes = "The record says why, in\n" + DetailsDir;
		}
	}
	//A series whose drift or a channel took another frame's answer on more than half its frames after frame 1
	if (TallyWarnWords != "") ewNotes = ewNotes + "\n" + TallyWarnWords;
	/* At the edge of the search range: a series whose drift or a
	 * channel reached it with frames on another frame's answer, whatever their
	 * share, and a channel not aligned because its shift reached it, which the
	 * result screen allows only Do not align. Then how to widen the range
	 */
	ewEdge = TallyEdgeWords;
	ewEdgeChannels = 0;
	for (ewC = 0; ewC < ChannelsDetected; ewC++) {
		if (RecReason[ewC] != REASON_EDGE_KEPT) continue;
		ewEdgeChannels++;
		ewWords = ChannelWords(ewC + 1);
		if (ewEdge != "") ewEdge = ewEdge + "\n";
		ewEdge = ewEdge + ewWords + " was not aligned: its shift reached the edge of the " + d2s(OffsetSearchRange, 0) + " px search range";
	}
	if (ewEdge != "") {
		ewThem = "them";
		if (TallyEdgeWords == "" && ewEdgeChannels == 1) ewThem = "it";
		ewNotes = ewNotes + "\n" + ewEdge + "\n" + WiderRangeWords(ewThem);
	}
	if (Scripted == 1) {
		Said(ewTitle + "\n" + ewBody + "\n" + ewNotes);
		return;
	}
	EndOfRun(ewTitle, ewBody, ewNotes, "");
}

///////////////////////// the kind of offset (section 0) ///////////////////////
//From here to the small helpers, the same text in both programs (verify.sh)

/* The kind of offset the launcher chose, from the Java system property
 * channel.alignment.offset, read once and cleared: random, calculate or apply.
 * A harness gives it as offset=. With neither, the kind is random, so a
 * program started on its own measures every image
 */
function ReadOffsetKind() {
	rokCode = "var p = Packages.java.lang.System.getProperty('channel.alignment.offset');\n"
		+ "Packages.java.lang.System.clearProperty('channel.alignment.offset');\n"
		+ "'' + (p == null ? '' : p);";
	rokOut = eval("script", rokCode);
	if (Scripted == 1) rokOut = ScOffset;
	OffsetKind = "random";
	if (rokOut == "calculate") OffsetKind = "calculate";
	if (rokOut == "apply") OffsetKind = "apply";
	//The launcher's align: the corrections window says which (AskCorrectionsOf)
	if (rokOut == "align") OffsetKind = "align";
}

//The kind of offset, as the windows' titles say it. The key random is
//Per-image offset to the operator
function KindWords() {
	if (OffsetKind == "align") return PLUGIN_NAME;
	if (DriftOnly == 1) return "Drift correction";
	if (OffsetKind == "calculate") return "Calculate channel offset from beads";
	if (OffsetKind == "apply") return "Deterministic offset";
	return "Per-image offset";
}


/* WHOLE PIXEL OR SUB-PIXEL, the first window's third choice, through the
 * Java system property channel.alignment.sampling (whole or subpixel), read
 * once and cleared, or a harness's sampling=. Whole pixel when neither says.
 * Calculate offset writes no image, so it moves nothing either way: its
 * offsets file holds each channel's sub-pixel median and its whole pixels, and
 * Apply offset takes whichever its own choice says
 */
function ReadSampling() {
	rsmCode = "var p = Packages.java.lang.System.getProperty('channel.alignment.sampling');\n"
		+ "Packages.java.lang.System.clearProperty('channel.alignment.sampling');\n"
		+ "'' + (p == null ? '' : p);";
	rsmOut = eval("script", rsmCode);
	if (Scripted == 1) {
		rsmOut = ScSampling;
		if (rsmOut != "") {
			if (rsmOut != "whole") {
				if (rsmOut != "subpixel") Refuse("HARNESS: sampling= takes whole or subpixel");
			}
		}
	}
	SamplingChosen = "whole";
	if (rsmOut == "subpixel") SamplingChosen = "subpixel";
	Sampling = SamplingChosen;
	if (OffsetKind == "calculate") Sampling = "whole";
}

//The choice as the first window words it
function SamplingName() {
	if (SamplingChosen == "subpixel") return "Align to decimal";
	return "Align to integer";
}

/* A CHANNEL MOVED, the one place an image that is written is moved: the
 * slice showing, by mvX, mvY px, +x right, +y down (Translate, the current
 * slice only: on a composite in composite mode it otherwise moves every channel
 * [rulebook]). Whole pixel moves it by whole pixels, interpolation None, so every
 * value is one the camera recorded. Sub-pixel resamples it to the sub-pixel
 * shift by Bicubic interpolation. What moves in is 0, and the crop takes it off
 */
function MoveChannel(mvX, mvY) {
	run("Translate...", MoveOptions(mvX, mvY));
}

//The move's words for Translate, the one move's: MoveChannel's, and FramesImage's on each plane it writes
function MoveOptions(moX, moY) {
	if (Sampling == "subpixel") {
		moOut = "x=" + d2s(moX, 6) + " y=" + d2s(moY, 6) + " interpolation=" + SUBPIXEL_INTERPOLATION + " slice";
		return moOut;
	}
	moOut = "x=" + d2s(moX, 0) + " y=" + d2s(moY, 0) + " interpolation=None slice";
	return moOut;
}

/* THE SHIFT EACH CHANNEL IS MOVED BY when its image is written, and its
 * leftover sub-pixel offset: the sub-pixel shift measured less the shift moved,
 * which a measurement made from coordinates on the aligned image adds back.
 * Whole pixel moves a channel by its whole pixels. Sub-pixel moves it by the
 * sub-pixel shift itself, to the thousandth as recorded, so nothing is left over. A channel the path does not
 * move moves by 0, its leftover unknown (LeftKnown 0), but the reference's is
 * 0. Apply offset moves every channel by its offset, its leftover known where
 * the offsets' source states their sub-pixel medians. Then the crop: the
 * largest shift moved, rounded up, from both sides. When a channel moves
 * by part of a pixel, its whole pixels plus 2 on each axis, past the edge band
 * ImageJ's Bicubic fills by bilinear. Into MoveX, MoveY, LeftX, LeftY,
 * LeftKnown, CropX, CropY and CropEdge
 */
function FillMoves() {
	fmN = RecReason.length;
	MoveX = newArray(fmN);
	MoveY = newArray(fmN);
	LeftX = newArray(fmN);
	LeftY = newArray(fmN);
	LeftKnown = newArray(fmN);
	fmMaxX = 0;
	fmMaxY = 0;
	CropEdge = 0;
	for (fm = 0; fm < fmN; fm++) {
		fmC = fm % ChannelsDetected;
		fmWhy = RecReason[fm];
		if (fmWhy == "Reference") {
			LeftKnown[fm] = 1;
			continue;
		}
		if (OffsetKind == "apply") {
			MoveX[fm] = RecDx[fm];
			MoveY[fm] = RecDy[fm];
			if (TransSubKnown[fmC] == 1) {
				LeftX[fm] = TransSubX[fmC] - MoveX[fm];
				LeftY[fm] = TransSubY[fmC] - MoveY[fm];
				LeftKnown[fm] = 1;
			}
		} else if (AppliedByMeasure(fmWhy) == 1) {
			MoveX[fm] = RecDx[fm];
			MoveY[fm] = RecDy[fm];
			if (Sampling == "subpixel") {
				MoveX[fm] = RecSubX[fm];
				MoveY[fm] = RecSubY[fm];
			}
			LeftX[fm] = RecSubX[fm] - MoveX[fm];
			LeftY[fm] = RecSubY[fm] - MoveY[fm];
			LeftKnown[fm] = 1;
		}
		//Sub-pixel moves by the shift to the thousandth, as the shifts file and the properties give it, so what is recorded is what was done
		if (Sampling == "subpixel") {
			MoveX[fm] = round(MoveX[fm] * 1000) / 1000;
			MoveY[fm] = round(MoveY[fm] * 1000) / 1000;
			LeftX[fm] = 0;
			LeftY[fm] = 0;
		}
		if (abs(MoveX[fm]) > fmMaxX) fmMaxX = abs(MoveX[fm]);
		if (abs(MoveY[fm]) > fmMaxY) fmMaxY = abs(MoveY[fm]);
		if (MoveX[fm] != round(MoveX[fm])) CropEdge = 1;
		if (MoveY[fm] != round(MoveY[fm])) CropEdge = 1;
	}
	CropX = -floor(-fmMaxX);
	CropY = -floor(-fmMaxY);
	//ImageJ's Bicubic fills a pixel by bilinear when it samples within a pixel of the edge (getBicubicInterpolatedPixel), on either axis: those go too
	if (CropEdge == 1) {
		CropX = floor(fmMaxX) + 2;
		CropY = floor(fmMaxY) + 2;
	}
}

//A shift as the shifts file and the images' properties give it: whole pixels, or in Sub-pixel to the thousandth
function ShiftText(stV) {
	if (Sampling == "subpixel") {
		stOut = Fixed(stV, 3);
		return stOut;
	}
	stOut = Fixed(stV, 0);
	return stOut;
}

/* THE INFO AN IMAGE OPENED WITH, read right after OpenSeries, before
 * anything else touches the image, and written back unchanged into the aligned
 * image (SaveAligned). An ImageJ TIFF's is its own, read from its header by
 * TiffDecoder, no pixels: Bio-Formats, which opens every image here, gives a
 * table of its own in place of it. Any other file's is what Bio-Formats gave,
 * an .ome.tif's too: Micro-Manager writes an ImageJ description beside its
 * OME-XML, and the Info is Bio-Formats' (as Image metadata.js reads it)
 */
function OpenedInfo(oiPath) {
	oiInfo = getMetadata("Info");
	oiOld = call("java.lang.System.setProperty", "channel.alignment.info.path", oiPath);
	oiCode = "var out = 'NONE';\n"
		+ "try {\n"
		+ "  var f = new Packages.java.io.File(String(Packages.java.lang.System.getProperty('channel.alignment.info.path')));\n"
		+ "  var n = String(f.getName()).toLowerCase();\n"
		+ "  var ome = (n.length > 8 && n.substring(n.length - 8) == '.ome.tif') || (n.length > 9 && n.substring(n.length - 9) == '.ome.tiff');\n"
		+ "  if (!ome && f.isFile() && (n.length > 4 && (n.substring(n.length - 4) == '.tif' || n.substring(n.length - 5) == '.tiff'))) {\n"
		+ "    var td = new Packages.ij.io.TiffDecoder(String(f.getParent()) + Packages.java.io.File.separator, String(f.getName()));\n"
		+ "    var fi = td.getTiffInfo();\n"
		+ "    if (fi != null && fi.length > 0 && fi[0].description != null && String(fi[0].description).indexOf('ImageJ=') == 0) {\n"
		+ "      out = 'IJ|' + (fi[0].info == null ? '' : String(fi[0].info));\n"
		+ "    }\n"
		+ "  }\n"
		+ "} catch (e) { out = 'NONE'; }\n"
		+ "Packages.java.lang.System.clearProperty('channel.alignment.info.path');\n"
		+ "out;";
	oiGot = eval("script", oiCode);
	if (startsWith(oiGot, "IJ|")) oiInfo = substring(oiGot, 3);
	return oiInfo;
}

/* AN IMAGE WRITTEN: the moved and cropped image showing keeps the
 * Info it opened with, unchanged, so it still names its source and holds its
 * keys. What SHOC did goes in ImageJ properties of its own, never in the Info:
 * whether it was resampled, and per channel the shift moved and the leftover
 * sub-pixel offset, "none" where it is unknown. Then saved as an ImageJ TIFF.
 * saIdx is the image's number, its channels' slots after it
 */
function SaveAligned(saIdx, saInfo, saPath) {
	setMetadata("Info", saInfo);
	saXs = "";
	saYs = "";
	saLx = "";
	saLy = "";
	for (sa = 0; sa < ChannelsDetected; sa++) {
		saSlot = saIdx * ChannelsDetected + sa;
		if (sa > 0) {
			saXs = saXs + ",";
			saYs = saYs + ",";
			saLx = saLx + ",";
			saLy = saLy + ",";
		}
		saXs = saXs + ShiftText(MoveX[saSlot]);
		saYs = saYs + ShiftText(MoveY[saSlot]);
		if (LeftKnown[saSlot] == 1) {
			saLx = saLx + Fixed(LeftX[saSlot], 3);
			saLy = saLy + Fixed(LeftY[saSlot], 3);
		} else {
			saLx = saLx + "none";
			saLy = saLy + "none";
		}
	}
	Property.set(PROPERTY_ALIGNMENT, AlignmentProperty());
	Property.set(PROPERTY_SHIFT_X, saXs);
	Property.set(PROPERTY_SHIFT_Y, saYs);
	Property.set(PROPERTY_LEFTOVER_X, saLx);
	Property.set(PROPERTY_LEFTOVER_Y, saLy);
	saveAs("Tiff", saPath);
}

/* AN IMAGE READ A PLANE AT A TIME, WRITTEN SO: the aligned image made
 * as ImageJ writes it, each plane read from the image showing (Bio-Formats'
 * virtual stack, its one reader), moved by its channel's move in its frame
 * (MoveOptions, as MoveChannel moves it), cropped to fiX, fiY, fiW x fiH and
 * labelled by its channel's name, then let go: a stack that makes each plane
 * when it is asked for. The TIFF is the one the image opened whole gives,
 * byte for byte: the image's calibration, mode and colour tables, and each
 * channel's display range the minimum and maximum over every plane, as
 * Bio-Formats' autoscale gives an image opened whole, read here by a reader of
 * its own (MinMaxCalculator), a plane at a time, the ZIP's TIFF held read
 * again (zipOnce). fiMoves holds each channel's move in each frame, channel by
 * channel, "" for none, and fiLabels each channel's label. The image read is
 * renamed "_FramesSource", and the one made shown as "Aligned", for
 * SaveAligned. Returns "OK", or "ERROR|" and why
 */
function FramesImage(fiPath, fiSeries, fiMoves, fiLabels, fiX, fiY, fiW, fiH) {
	fiOld = call("java.lang.System.setProperty", "channel.alignment.frames.path", fiPath);
	fiOld = call("java.lang.System.setProperty", "channel.alignment.frames.series", d2s(fiSeries, 0));
	fiOld = call("java.lang.System.setProperty", "channel.alignment.frames.moves", String.join(fiMoves, "\n"));
	fiOld = call("java.lang.System.setProperty", "channel.alignment.frames.labels", String.join(fiLabels, "\n"));
	fiOld = call("java.lang.System.setProperty", "channel.alignment.frames.box", "" + d2s(fiX, 0) + "," + d2s(fiY, 0) + "," + d2s(fiW, 0) + "," + d2s(fiH, 0));
	rename("_FramesSource");
	//In a function, so neither image is held in a global of the script (OpenSeries)
	fiCode = "" + ZipOnceCode() + "(function() {\n"
		+ "var r = 'ERROR|nothing written';\n"
		+ "var sp = Packages.java.lang.System;\n"
		+ "var ranges = null;\n"
		+ "var zo = zipOnce(Packages.java.lang.System.getProperty('channel.alignment.frames.path'));\n"
		+ "try {\n"
		+ "  var rd = new Packages.loci.formats.MinMaxCalculator(new Packages.loci.formats.ChannelSeparator(new Packages.loci.formats.ImageReader()));\n"
		+ "  rd.setGroupFiles(false);\n"
		+ "  try {\n"
		+ "    rd.setId(zo.id);\n"
		+ "    rd.setSeries(parseInt(String(sp.getProperty('channel.alignment.frames.series')), 10));\n"
		+ "    var np = rd.getImageCount();\n"
		+ "    for (var i = 0; i < np; i++) rd.openBytes(i);\n"
		+ "    ranges = [];\n"
		+ "    for (var c = 0; c < rd.getSizeC(); c++) ranges.push([Number(rd.getChannelGlobalMinimum(c)), Number(rd.getChannelGlobalMaximum(c))]);\n"
		+ "  } finally { rd.close(); }\n"
		+ "} catch (e) { zo.failed = true; r = 'ERROR|' + e; } finally { zipDone(zo); }\n"
		+ "if (ranges == null) return r;\n"
		+ "try {\n"
		+ "  var IJ = Packages.ij.IJ;\n"
		+ "  var src = IJ.getImage();\n"
		+ "  var st = src.getStack();\n"
		+ "  var C = src.getNChannels(), Z = src.getNSlices(), T = src.getNFrames();\n"
		+ "  var W = src.getWidth(), H = src.getHeight();\n"
		+ "  var box = String(sp.getProperty('channel.alignment.frames.box')).split(',');\n"
		+ "  var bx = parseInt(box[0], 10), by = parseInt(box[1], 10), bw = parseInt(box[2], 10), bh = parseInt(box[3], 10);\n"
		+ "  var moves = String(sp.getProperty('channel.alignment.frames.moves')).split('\\n');\n"
		+ "  var labels = String(sp.getProperty('channel.alignment.frames.labels')).split('\\n');\n"
		+ "  var n = st.getSize();\n"
		+ "  var cm = st.getColorModel();\n"
		+ "  var cut = bw != W || bh != H;\n"
		+ "  var make = {\n"
		+ "    getProcessor: function(k) {\n"
		+ "      var c = (k - 1) % C;\n"
		+ "      var t = Math.floor((k - 1) / (C * Z));\n"
		+ "      var ip = st.getProcessor(k);\n"
		+ "      var o = (c * T + t < moves.length) ? moves[c * T + t] : '';\n"
		+ "      if (o != '') {\n"
		+ "        ip = ip.duplicate();\n"
		+ "        var one = new Packages.ij.ImagePlus('_move', ip);\n"
		+ "        IJ.run(one, 'Translate...', o);\n"
		+ "        ip = one.getProcessor();\n"
		+ "      }\n"
		+ "      if (cut) { ip.setRoi(bx, by, bw, bh); ip = ip.crop(); }\n"
		+ "      if (cm != null) ip.setColorModel(cm);\n"
		+ "      return ip;\n"
		+ "    },\n"
		+ "    getSize: function() { return n; },\n"
		+ "    getSliceLabel: function(k) { var c = (k - 1) % C; return (c < labels.length) ? labels[c] : null; }\n"
		+ "  };\n"
		+ "  var VS = Packages.ij.VirtualStack;\n"
		+ "  var vs = null;\n"
		+ "  if (typeof Java != 'undefined' && Java.extend) vs = new (Java.extend(VS, make))(bw, bh, cm, '');\n"
		+ "  else vs = new JavaAdapter(VS, make, bw, bh, cm, '');\n"
		+ "  var out = new Packages.ij.ImagePlus('Aligned', vs);\n"
		+ "  out.setDimensions(C, Z, T);\n"
		+ "  out.setOpenAsHyperStack(src.isHyperStack());\n"
		+ "  out.setCalibration(src.getCalibration().copy());\n"
		+ "  if (src.isComposite()) {\n"
		+ "    var L = src.getLuts();\n"
		+ "    for (var j = 0; j < L.length && j < ranges.length; j++) { L[j].min = ranges[j][0]; L[j].max = ranges[j][1]; }\n"
		+ "    var ci = new Packages.ij.CompositeImage(out, src.getMode());\n"
		+ "    ci.setLuts(L);\n"
		+ "    out = ci;\n"
		+ "    out.setPosition(1, 1, 1);\n"
		+ "    out.setDisplayRange(L[0].min, L[0].max);\n"
		+ "  } else if (src.getBitDepth() != 24 && ranges.length > 0) {\n"
		+ "    out.setDisplayRange(ranges[0][0], ranges[0][1]);\n"
		+ "  }\n"
		+ "  out.setPosition(1, 1, 1);\n"
		+ "  out.show();\n"
		+ "  r = 'OK';\n"
		+ "} catch (e2) { r = 'ERROR|' + e2; }\n"
		+ "return r;\n"
		+ "})();";
	fiOut = eval("script", fiCode);
	if (fiOut == "") fiOut = "ERROR|the writing script did not run";
	return fiOut;
}

//A shifts row's four numbers for one slot: the shift moved, then the leftover, empty where it is unknown
function ShiftsColumns(scSlot) {
	scOut = "" + ShiftText(MoveX[scSlot]) + "," + ShiftText(MoveY[scSlot]) + ",";
	if (LeftKnown[scSlot] == 1) {
		scOut = scOut + Fixed(LeftX[scSlot], 3) + "," + Fixed(LeftY[scSlot], 3);
		return scOut;
	}
	scOut = scOut + ",";
	return scOut;
}

//The summary's line on Align to integer or Align to decimal, under its heading
function SamplingShort() {
	if (OffsetKind == "calculate") return "";
	if (Sampling == "subpixel") {
		ssOut = "Align to decimal: the moved channels resampled (" + SUBPIXEL_INTERPOLATION + ") to their sub-pixel shifts. Not for intensity measurements\n";
		return ssOut;
	}
	ssOut = "Align to integer: never resampled. The leftover sub-pixel offset is what a measurement made from coordinates adds back\n";
	return ssOut;
}

//A channel's leftover sub-pixel offset, as a line's last words: whole pixel only, where it is known
function LeftoverWords(lwSlot) {
	if (Sampling != "whole") return "";
	if (LeftKnown[lwSlot] != 1) return "";
	lwOut = ". Leftover x " + Fixed(LeftX[lwSlot], 3) + ", y " + Fixed(LeftY[lwSlot], 3) + " px";
	return lwOut;
}

//", rounded up" after a crop's words when a sub-pixel shift set it
function RoundedWords() {
	if (CropEdge == 1) return ", its whole pixels plus 2, past the edge where ImageJ's Bicubic is bilinear";
	return "";
}

/* THE READER for the sampling verdict, loaded once when Sub-pixel
 * writes images. It never stops the run: missing or broken, the record says
 * the verdict could not be read, and why
 */
function LoadImageMetadata() {
	ImageMetadataSource = "";
	ImageMetadataRules = "";
	ImageMetadataWhy = "";
	if (Sampling != "subpixel") return;
	if (OffsetKind == "calculate") return;
	limPath = CaRoot + IMAGE_METADATA_REL;
	if (!File.exists(limPath)) {
		ImageMetadataWhy = "the reader is missing, " + limPath;
		return;
	}
	limSource = File.openAsString(limPath);
	limCode = limSource + "\n'' + typeof ImageMetadata;";
	limAnswer = eval("script", limCode);
	if (limAnswer != "object") {
		ImageMetadataWhy = "the reader did not load, its script engine answered [" + limAnswer + "]";
		return;
	}
	//With zipOnce beside it, so the verdict reads a ZIP as the programs do
	ImageMetadataSource = "" + ZipOnceCode() + limSource;
	//The sampling rules in the reader's own words, so the record says what the verdict used
	ImageMetadataRules = eval("script", limSource + "\n'' + ImageMetadata.ruleWords();");
}

/* THE SAMPLING VERDICT IN THE DETAILS: for an image a Sub-pixel run
 * wrote, the Resampling calculator's fields read from the image's source file by
 * the same reader, and per channel that moved its minimum sampling and
 * whether the actual sampling is adequate, as rows of Channel sampling.csv. A field
 * nothing states is not stated. Nothing on screen, and nothing stops. svIdx is
 * the image's number, its channels' slots after it. Each channel is judged by
 * the type the run gave it, BrightfieldChannels, a brightfield channel by the
 * reader's brightfield rule
 */
function SamplingVerdict(svPath, svSeries, svRel, svIdx) {
	svMoved = "";
	//A series: every channel moved in any frame, the reference too when the drift moved it, from its moves in hand (SeriesMoves)
	svFrames = 0;
	if (RecFrames[svIdx] > 1) svFrames = 1;
	for (sv = 0; sv < ChannelsDetected; sv++) {
		svSlot = svIdx * ChannelsDetected + sv;
		svIs = 0;
		if (MoveX[svSlot] != 0 || MoveY[svSlot] != 0) svIs = 1;
		if (svFrames == 1) {
			svIs = 0;
			for (svTi = 0; svTi < DriftT; svTi++) {
				if (SeriesMoveX[sv * DriftT + svTi] != 0 || SeriesMoveY[sv * DriftT + svTi] != 0) svIs = 1;
			}
		}
		if (svIs == 0) continue;
		if (svMoved != "") svMoved = svMoved + ",";
		svMoved = svMoved + d2s(sv + 1, 0);
	}
	if (svMoved == "") return;
	SamplingImages++;
	if (ImageMetadataSource == "") {
		if (SamplingUnread == "") SamplingUnread = ImageMetadataWhy;
		return;
	}
	svOld = call("java.lang.System.setProperty", "channel.alignment.verdict.path", svPath);
	svOld = call("java.lang.System.setProperty", "channel.alignment.verdict.series", d2s(svSeries, 0));
	svOld = call("java.lang.System.setProperty", "channel.alignment.verdict.moved", svMoved);
	svOld = call("java.lang.System.setProperty", "channel.alignment.verdict.prefix", "" + CsvField(svRel) + "," + d2s(svSeries + 1, 0) + ",");
	svOld = call("java.lang.System.setProperty", "channel.alignment.verdict.bright", BrightfieldChannels);
	svCode = ImageMetadataSource + "\n"
		+ "var out = 'ERROR|nothing read';\n"
		+ "try {\n"
		+ "  var sp = Packages.java.lang.System;\n"
		+ "  var path = String(sp.getProperty('channel.alignment.verdict.path'));\n"
		+ "  var series = parseInt(String(sp.getProperty('channel.alignment.verdict.series')), 10);\n"
		+ "  var moved = String(sp.getProperty('channel.alignment.verdict.moved')).split(',');\n"
		+ "  var prefix = String(sp.getProperty('channel.alignment.verdict.prefix'));\n"
		+ "  var bright = String(sp.getProperty('channel.alignment.verdict.bright'));\n"
		+ "  var fields = function(line) {\n"
		+ "    var o = [], cur = '', q = false;\n"
		+ "    for (var i = 0; i < line.length; i++) {\n"
		+ "      var c = line.charAt(i);\n"
		+ "      if (q) { if (c == '\"') { if (i + 1 < line.length && line.charAt(i + 1) == '\"') { cur += '\"'; i++; } else q = false; } else cur += c; }\n"
		+ "      else if (c == '\"') q = true;\n"
		+ "      else if (c == ',') { o.push(cur); cur = ''; }\n"
		+ "      else cur += c;\n"
		+ "    }\n"
		+ "    o.push(cur);\n"
		+ "    return o;\n"
		+ "  };\n"
		+ "  var lines = String(ImageMetadata.detailsRows(path, series, bright)).replace(/\\r/g, '').split('\\n');\n"
		+ "  var head = fields(lines[0]);\n"
		+ "  var vAt = -1;\n"
		+ "  for (var h = 0; h < head.length; h++) { if (head[h] == 'Verdict') vAt = h; }\n"
		+ "  if (vAt < 0) throw 'the reader gave no Verdict column';\n"
		+ "  var rows = [], fine = 0, coarse = 0, none = 0, seen = {}, whole = false;\n"
		+ "  for (var r = 1; r < lines.length; r++) {\n"
		+ "    if (lines[r] == '') continue;\n"
		+ "    var F = fields(lines[r]);\n"
		+ "    var n = parseInt(F[0], 10);\n"
		+ "    if (isNaN(n)) { if (!whole) rows.push(prefix + lines[r]); whole = true; continue; }\n"
		+ "    var ch = '' + n, hit = false;\n"
		+ "    for (var m = 0; m < moved.length; m++) { if (moved[m] == ch) hit = true; }\n"
		+ "    if (!hit) continue;\n"
		+ "    seen[ch] = true;\n"
		+ "    rows.push(prefix + lines[r]);\n"
		+ "    if (F[vAt] == 'Adequate sampling, sub-pixel allowed') fine++; else if (F[vAt] == 'Undersampled, whole-pixel recommended') coarse++; else none++;\n"
		+ "  }\n"
		+ "  for (var u = 0; u < moved.length; u++) { if (!seen[moved[u]]) none++; }\n"
		+ "  out = 'OK|' + fine + '|' + coarse + '|' + none + '|Source_Path,Series,' + lines[0] + '\\n' + rows.join('\\n');\n"
		+ "} catch (e) { out = 'ERROR|' + e; }\n"
		+ "out;";
	svGot = eval("script", svCode);
	if (!startsWith(svGot, "OK|")) {
		if (SamplingUnread == "") SamplingUnread = File.getName(svPath) + ": " + replace(svGot, "ERROR|", "");
		return;
	}
	svAt = indexOf(svGot, "\n");
	svHead = split(substring(svGot, 0, svAt), "|");
	svRows = substring(svGot, svAt + 1);
	SamplingFine = SamplingFine + parseInt(svHead[1]);
	SamplingCoarse = SamplingCoarse + parseInt(svHead[2]);
	SamplingUnstated = SamplingUnstated + parseInt(svHead[3]);
	if (!File.exists(DetailsDir + SAMPLING_FILE)) File.append(svHead[4], DetailsDir + SAMPLING_FILE);
	if (svRows != "") File.append(svRows, DetailsDir + SAMPLING_FILE);
}

//The record's lines on the sampling verdict: Sub-pixel runs that wrote images only
function VerdictWords() {
	if (Sampling != "subpixel") return "";
	if (OffsetKind == "calculate") return "";
	if (SamplingImages == 0) return "";
	vwOut = "  Sampling, read from each written image's source file by the Resampling calculator's reader, per channel moved: ";
	vwOut = vwOut + CountWords(SamplingFine, "row", "rows") + " adequately sampled, " + d2s(SamplingCoarse, 0) + " undersampled, " + d2s(SamplingUnstated, 0) + " not stated";
	if (File.exists(DetailsDir + SAMPLING_FILE)) vwOut = vwOut + ". Each in " + SAMPLING_FILE;
	vwOut = vwOut + "\n";
	if (ImageMetadataRules != "") vwOut = vwOut + "  Adequate sampling means actual sampling no larger than the minimum sampling, " + ImageMetadataRules + ": the Nyquist criterion, necessary but not sufficient\n";
	if (SamplingUnread != "") vwOut = vwOut + "  Not read for every image: " + SamplingUnread + "\n";
	return vwOut;
}

//The images' alignment property: what was done to them, so a resampled image is never taken for raw intensities
function AlignmentProperty() {
	apOut = PLUGIN_NAME + " " + ProgramVersion + ". ";
	if (Sampling == "subpixel") {
		apOut = apOut + "Align to decimal: the moved channels resampled (" + SUBPIXEL_INTERPOLATION + "). Not for intensity measurements";
		return apOut;
	}
	apOut = apOut + "Align to integer: every channel moved by whole pixels, never resampled";
	return apOut;
}

/* The record's and the summary's lines on the choice: what it did, and
 * where the leftover or the resampling is said
 */
function SamplingWords() {
	if (OffsetKind == "calculate") {
		swdOut = "Align to integer or Align to decimal: " + SamplingName() + " was chosen, which applies only where images are written. Calculate channel offset from beads writes none\n"
			+ "  " + OFFSETS_FILE + " holds each channel's sub-pixel median and its whole pixels, so Deterministic offset can take either\n";
		return swdOut;
	}
	if (Sampling == "subpixel") {
		swdOut = "Align to decimal: each moved channel resampled by " + SUBPIXEL_INTERPOLATION + " interpolation to its sub-pixel shift\n"
			+ "  For display and tracking, not for intensity measurements: interpolation changes the moved channel's noise and blunts bright peaks\n"
			+ "  The aligned images say they were resampled in their ImageJ property " + PROPERTY_ALIGNMENT + ", their Info unchanged\n";
		swdOut = swdOut + VerdictWords();
		return swdOut;
	}
	swdOut = "Align to integer: every channel moved by whole pixels, never resampled, so every value is one the camera recorded\n"
		+ "  Each channel's leftover sub-pixel offset, which a measurement made from coordinates can add back, is in " + SHIFTS_FILE + "\n"
		+ "  and in the aligned images' ImageJ properties " + PROPERTY_LEFTOVER_X + " and " + PROPERTY_LEFTOVER_Y + ", their Info unchanged\n";
	return swdOut;
}

//A refusal or end window's words, for a harness, which sees no window: added to its said file
function Said(sdWords) {
	if (Scripted != 1) return;
	if (ScSaid == "") return;
	File.append(sdWords + "\n----", ScSaid);
}

//A run ended in words saying why: the words added to a harness's said file, and SHOC's own images closed, never one open before the run (RefuseIfImagesOpen)
function Refuse(rfWords) {
	ZipLetGo();
	Said(rfWords);
	if (OnlyOwnImages == 1) close("*");
	exit(rfWords);
}

//A run ended without words, at a Cancel or a window closed before it was answered: SHOC's own images closed, as Refuse closes them
function EndQuietly() {
	ZipLetGo();
	if (OnlyOwnImages == 1) close("*");
	exit();
}

/* NO RUN WITH AN IMAGE OPEN: SHOC closes every open image as it works
 * (close("*"), which discards unsaved changes without asking), so a run starts
 * only when no image is open, before anything is read, asked or opened. The
 * images are counted as close("*") counts them, from WindowManager's list,
 * which holds the batch-mode images of a macro that called this one too, or by
 * ImageJ's own count should the script not answer. Refused in words naming the
 * first few, and nothing closed, as the launcher refuses before its first
 * window (OpenImagesWords). Once it passes, every image open is SHOC's own,
 * which Refuse and EndQuietly close (OnlyOwnImages)
 */
function RefuseIfImagesOpen() {
	opnCode = "var ids = Packages.ij.WindowManager.getIDList();\n"
		+ "var n = (ids == null) ? 0 : ids.length;\n"
		+ "var out = '' + n;\n"
		+ "for (var i = 0; i < n && i < " + d2s(OPEN_TITLES_SHOWN, 0) + "; i++) {\n"
		+ "\tvar imp = Packages.ij.WindowManager.getImage(ids[i] | 0);\n"
		+ "\tvar t = (imp == null) ? '' : '' + imp.getTitle();\n"
		+ "\tout = out + String.fromCharCode(10) + (t == '' ? 'Untitled' : t);\n"
		+ "}\n"
		+ "out;";
	opnOut = eval("script", opnCode);
	opnLines = split(opnOut, "\n");
	opnN = NaN;
	if (opnLines.length > 0) opnN = parseInt(opnLines[0]);
	if (isNaN(opnN)) {
		opnN = nImages;
		opnLines = newArray(1);
	}
	if (opnN < 1) {
		OnlyOwnImages = 1;
		return;
	}
	opnWords = d2s(opnN, 0) + " images are open in Fiji";
	if (opnN == 1) opnWords = "An image is open in Fiji";
	opnShown = opnLines.length - 1;
	if (opnShown > 0) {
		opnWords = opnWords + ":";
		for (opn = 1; opn <= opnShown; opn++) opnWords = opnWords + "\n  " + opnLines[opn];
		if (opnN > opnShown) opnWords = opnWords + "\n  and " + d2s(opnN - opnShown, 0) + " more";
	} else {
		opnWords = opnWords + ".";
	}
	opnWords = opnWords + "\n \n" + OPEN_IMAGES_WORDS;
	Said(opnWords);
	exit(opnWords);
}

//The folder holding a folder, with its slash, "" at the top of a drive or share
function ParentOf(poDir) {
	poP = replace(poDir, "\\\\", "/");
	if (endsWith(poP, "/")) poP = substring(poP, 0, lengthOf(poP) - 1);
	poAt = lastIndexOf(poP, "/");
	if (poAt < 0) return "";
	poOut = substring(poP, 0, poAt + 1);
	if (poOut == "/") return "";
	if (poOut == "//") return "";
	return poOut;
}

//A folder's own name, without the folders above it
function LeafOf(lfDir) {
	lfP = replace(lfDir, "\\\\", "/");
	if (endsWith(lfP, "/")) lfP = substring(lfP, 0, lengthOf(lfP) - 1);
	lfAt = lastIndexOf(lfP, "/");
	lfOut = substring(lfP, lfAt + 1);
	return lfOut;
}

/* 1 when a folder is inside this plugin's own output, or is it: a details
 * folder, or an Aligned or Offsets folder holding one, at any level from the
 * folder up. A folder of the operator's that only shares the name, holding no
 * details folder, is not
 */
function OwnOutputAbove(ooDir) {
	ooAt = SlashFolder(ooDir);
	ooDetails = toLowerCase(DETAILS_FOLDER);
	ooClone = toLowerCase(CLONE_PREFIX);
	ooOffsets = toLowerCase(OFFSETS_PREFIX);
	while (ooAt != "") {
		ooLeaf = toLowerCase(LeafOf(ooAt));
		if (ooLeaf == ooDetails) return 1;
		ooMine = 0;
		if (startsWith(ooLeaf, ooClone)) ooMine = 1;
		if (startsWith(ooLeaf, ooOffsets)) ooMine = 1;
		if (ooMine == 1) {
			if (File.isDirectory(ooAt + DETAILS_FOLDER + "/")) return 1;
		}
		ooAt = ParentOf(ooAt);
	}
	return 0;
}

/* Offsets plot.js and Offsets windows.js, read once from the root as one
 * script, the plot first, and checked; every call on them is appended to their
 * text (OffsetsCall)
 */
function LoadOffsetsWindows() {
	lowPlot = CaRoot + OFFSETS_PLOT_REL;
	lowPath = CaRoot + OFFSETS_WINDOWS_REL;
	if (!File.exists(lowPlot)) Refuse(PLUGIN_NAME + "'s windows are missing:\n" + lowPlot + "\n \nInstall " + PLUGIN_NAME + " again.");
	if (!File.exists(lowPath)) Refuse(PLUGIN_NAME + "'s windows are missing:\n" + lowPath + "\n \nInstall " + PLUGIN_NAME + " again.");
	OffsetsWindowsSource = "" + File.openAsString(lowPlot) + "\n" + File.openAsString(lowPath);
	lowAnswer = OffsetsCall("'' + typeof OffsetsPlot + ' ' + typeof OffsetsWindows;");
	if (lowAnswer != "object object") Refuse(PLUGIN_NAME + "'s windows did not load on this ImageJ:\n" + lowPlot + "\n" + lowPath + "\n \n"
		+ "Its script engine answered [" + lowAnswer + "] where object object was expected.");
}

//One call on the offsets windows, in a try: its answer, or ERROR| with the reason, never ""
function OffsetsCall(ocCall) {
	ocCode = OffsetsWindowsSource + "\n(function() { try { return " + ocCall + " } catch (e) { return 'ERROR|' + e; } })();";
	ocOut = eval("script", ocCode);
	if (ocOut == "") ocOut = "ERROR|the window's script did not run";
	return ocOut;
}

/////////////////////// z stacks and time series ////////////////////////

/* AN IMAGE OF ANOTHER KIND THAN THE RUN'S. Every kind is aligned: flat images, z stacks, time series
 * and z stacks over time. In Align many images the representative image's
 * kind is the run's (KindWanted 0, 1, 2 or 3), and an image of another kind is
 * skipped and listed. "" when it is the run's kind, or when any kind is taken
 * (KindWanted -1, Align single image). krZ and krT are its slice and frame
 * counts
 */
function KindRefusal(krZ, krT) {
	if (KindWanted < 0) return "";
	if (KindWanted == 3) {
		if (krT < 2) {
			krOut = "Has one frame, the representative image has " + d2s(SeriesFrames, 0);
			return krOut;
		}
		if (krZ < 2) {
			krOut = "Has no z slices, the representative image has " + d2s(StackSlices, 0) + " in each frame";
			return krOut;
		}
		return "";
	}
	if (KindWanted == 2) {
		if (krZ > 1) {
			krOut = "Has " + d2s(krZ, 0) + " z slices, the representative image is a time series";
			return krOut;
		}
		if (krT > 1) return "";
		krOut = "Has one frame, the representative image has " + d2s(SeriesFrames, 0);
		return krOut;
	}
	if (krT > 1) {
		krOut = "Has " + d2s(krT, 0) + " frames, the representative image has one";
		return krOut;
	}
	if (KindWanted == 1) {
		if (krZ > 1) return "";
		krOut = "Has no z slices, the representative image has " + d2s(StackSlices, 0);
		return krOut;
	}
	if (krZ < 2) return "";
	krOut = "Has " + d2s(krZ, 0) + " z slices, the representative image has none";
	return krOut;
}

//"time series", or "z stack over time" for a run of z stacks over time, as operator lines name the kind
function SeriesNoun() {
	if (StackRun == 1) return "z stack over time";
	return "time series";
}

///////////////////////////// z stacks //////////////////////////////

/* A Z STACK IS ONE FIELD, MEASURED ON ONE SLICE.
 * The slice where its channels are sharpest together goes
 * through the 2D measurement unchanged, and each channel's translation moves
 * every slice. A cube's lateral offset is the same at any focus, so one slice
 * in focus carries what the stack has to say about it. SHOC assumes that each
 * channel's slices were taken through one cube setting and are in register
 * with each other, and it measures and moves along x and y only. None
 * of that is checked
 */

//The z stack slots, per image and per channel, cleared, and no series' slices kept. After AllocateRecommendations
function AllocateSlices() {
	asN = maxOf(1, PathCount);
	RecSlices = newArray(asN);
	RecSliceAt = newArray(asN);
	RecSliceSet = newArray(asN);
	for (asI = 0; asI < asN; asI++) RecSliceSet[asI] = "";
	RecSharpest = newArray(asN * maxOf(1, ChannelsDetected));
	RecSliceLo = newArray(asN);
	RecSliceHi = newArray(asN);
	FrameSliceKey = "";
	FrameSliceIdx = -1;
}

/* THE SLICE A Z STACK IS MEASURED ON, of the stack showing, image ssIdx: the
 * sharpest of its frame 1 (SharpestInFrame), over the channels SliceChannels
 * gives. A stack already picked over the same channels is not scored again.
 * Returns the slice, from 1
 */
function SharpestSlice(ssIdx) {
	getDimensions(ssW, ssH, ssC, ssZ, ssT);
	ssSet = SliceChannels();
	if (RecSliceAt[ssIdx] > 0) {
		if (RecSlices[ssIdx] == ssZ) {
			if (RecSliceSet[ssIdx] == ssSet) return RecSliceAt[ssIdx];
		}
	}
	ssBest = SharpestInFrame(ssIdx, 1, ssSet);
	RecSlices[ssIdx] = ssZ;
	RecSliceAt[ssIdx] = ssBest;
	RecSliceSet[ssIdx] = ssSet;
	return ssBest;
}

/* THE SHARPEST SLICE OF ONE FRAME, sfTi from 1, of the stack showing, image
 * sfIdx, over the channels sfSet (",1,2,"). Per slice and per
 * channel scored: the plane's 32-bit copy, Find Edges, squared, its mean.
 * That is the per-slice measure of FluoroMAP's TenengradBestSlice (Setup),
 * without its in-focus run, thresholds or microscope. Each channel's scores
 * are divided by its highest, so a bright channel does not outweigh a faint
 * one, and the slice of the highest sum is taken, the lower on a tie. Frame
 * 1's are kept: each scored channel's own sharpest slice (RecSharpest, 0
 * where not scored) and every score (SliceScores, channel by channel, slice
 * by slice). A z stack over time's other frames are scored alike, each on its
 * own (FrameSlice). Each channel is read at its own plane (ActualChannel),
 * and a channel the image does not hold is not scored. Returns the
 * slice, from 1
 */
function SharpestInFrame(sfIdx, sfTi, sfSet) {
	getDimensions(sfW, sfH, sfC, sfZ, sfT);
	sfSource = getTitle();
	sfScores = newArray(sfZ * ChannelsDetected);
	sfSum = newArray(sfZ);
	for (sfCh = 0; sfCh < ChannelsDetected; sfCh++) {
		if (sfTi == 1) RecSharpest[sfIdx * ChannelsDetected + sfCh] = 0;
		//A channel the image does not hold: never in SHOC, where an image of another channel count is skipped, one left out in FluoroMAP
		if (channelPosition[sfCh] < 1) continue;
		if (indexOf(sfSet, "," + d2s(sfCh + 1, 0) + ",") < 0) continue;
		//Its plane, which is not its number once a channel before it is left out
		sfPos = ActualChannel(sfCh + 1);
		sfTop = 0;
		sfTopAt = 0;
		for (sfZi = 1; sfZi <= sfZ; sfZi++) {
			selectImage(sfSource);
			Stack.setPosition(sfPos, sfZi, sfTi);
			//A live selection would restrict the filter to its bounds
			run("Select None");
			//No "duplicate" keyword: the current plane only
			run("Duplicate...", "title=_SliceWork");
			//32-bit before squaring: a gradient's square overflows 8 and 16 bits
			run("32-bit");
			run("Find Edges");
			run("Square");
			getRawStatistics(sfN, sfScore);
			close("_SliceWork");
			sfScores[sfCh * sfZ + sfZi - 1] = sfScore;
			if (sfScore > sfTop) {
				sfTop = sfScore;
				sfTopAt = sfZi;
			}
		}
		if (sfTi == 1) RecSharpest[sfIdx * ChannelsDetected + sfCh] = sfTopAt;
		if (sfTop <= 0) continue;
		for (sfZi = 0; sfZi < sfZ; sfZi++) sfSum[sfZi] = sfSum[sfZi] + sfScores[sfCh * sfZ + sfZi] / sfTop;
	}
	if (sfTi == 1) SliceScores = sfScores;
	sfBest = 1;
	for (sfZi = 2; sfZi <= sfZ; sfZi++) {
		if (sfSum[sfZi - 1] > sfSum[sfBest - 1]) sfBest = sfZi;
	}
	selectImage(sfSource);
	Stack.setPosition(1, sfBest, sfTi);
	return sfBest;
}

/* The channels a z stack's slice is picked over, as ",1,2,": those marked to
 * align, and the reference. Before any is marked (the sample that chooses the
 * reference runs first), every channel that can be aligned. Drift correction
 * alone, once its reference is chosen: the reference alone, as a time series
 * of one channel has it
 */
function SliceChannels() {
	if (DriftOnly == 1 && ReferenceChannel >= 1) return "," + d2s(ReferenceChannel, 0) + ",";
	scMarked = 0;
	for (sc = 0; sc < ChannelsDetected; sc++) {
		if (CorrectedChannel[sc] == 1) scMarked = 1;
	}
	scOut = ",";
	for (sc = 0; sc < ChannelsDetected; sc++) {
		scOn = 0;
		if (scMarked == 1) {
			if (CorrectedChannel[sc] == 1) scOn = 1;
			if ((sc + 1) == ReferenceChannel) scOn = 1;
		} else {
			scIs = CorrectableChannel(sc);
			if (scIs) scOn = 1;
		}
		if (scOn == 1) scOut = scOut + d2s(sc + 1, 0) + ",";
	}
	if (scOut == ",") {
		for (sc = 0; sc < ChannelsDetected; sc++) scOut = scOut + d2s(sc + 1, 0) + ",";
	}
	return scOut;
}

/* A Z STACK OPENED TO BE MEASURED becomes its sharpest slice, every channel,
 * named "Original Image": the measurement is only ever handed a plane. The
 * plane is cut from the stack, never a whole channel duplicated, and the
 * stack closed. A z stack over time has the slice picked on its frame 1 and
 * is left whole: FramePlane cuts that slice of frame 1, and each frame is
 * matched on its own sharpest slice. A flat image is left as
 * it is. From OpenIndex, image spIdx
 */
function SlicePlane(spIdx) {
	getDimensions(spW, spH, spC, spZ, spT);
	if (spZ < 2) return;
	spAt = SharpestSlice(spIdx);
	if (spT > 1) return;
	rename("_ZStack");
	run("Select None");
	run("Duplicate...", "title=[Original Image] duplicate slices=" + d2s(spAt, 0));
	close("_ZStack");
	selectImage("Original Image");
}

/* A z stack's step in microns as its file states it, OME PhysicalSizeZ
 * through Bio-Formats, 0 where it states none. Not the calibration ImageJ
 * shows, which reads 1 where the file is silent
 */
function ZStepMicrons(zmPath, zmSeries) {
	zmOld = call("java.lang.System.setProperty", "channel.alignment.zstep.path", zmPath);
	zmOld = call("java.lang.System.setProperty", "channel.alignment.zstep.series", d2s(zmSeries, 0));
	zmCode = "" + ZipOnceCode() + "var r = '0';\n"
		+ "var zo = zipOnce(Packages.java.lang.System.getProperty('channel.alignment.zstep.path'));\n"
		+ "try {\n"
		+ "  var sp = Packages.java.lang.System;\n"
		+ "  var rd = new Packages.loci.formats.ImageReader();\n"
		+ "  var meta = Packages.loci.formats.MetadataTools.createOMEXMLMetadata();\n"
		+ "  rd.setMetadataStore(meta);\n"
		+ "  rd.setGroupFiles(false);\n"
		+ "  try {\n"
		+ "    rd.setId(zo.id);\n"
		+ "    var s = parseInt(String(sp.getProperty('channel.alignment.zstep.series')), 10);\n"
		+ "    var z = meta.getPixelsPhysicalSizeZ(s);\n"
		+ "    if (z != null) {\n"
		+ "      var v = z.value(Packages.ome.units.UNITS.MICROMETER);\n"
		+ "      if (v != null && v.doubleValue() > 0) r = '' + v.doubleValue();\n"
		+ "    }\n"
		+ "  } finally { rd.close(); }\n"
		+ "} catch (e) { zo.failed = true; r = '0'; } finally { zipDone(zo); }\n"
		+ "r;";
	zmOut = eval("script", zmCode);
	zmV = parseFloat(zmOut);
	if (isNaN(zmV)) zmV = 0;
	return zmV;
}

//A step in microns as the read-back line writes it: to the thousandth, without trailing zeros
function StepText(stV) {
	stOut = d2s(stV, 3);
	while (endsWith(stOut, "0")) stOut = substring(stOut, 0, lengthOf(stOut) - 1);
	if (endsWith(stOut, ".")) stOut = substring(stOut, 0, lengthOf(stOut) - 1);
	return stOut;
}

/* THE READ-BACK LINE for a z stack, from its slice count swZ and
 * ZStepUm: "z stack, 34 slices 0.2 um apart", in the unit swMu as given, or
 * "z stack, 34 slices, their spacing not stated". "" for a flat image
 */
function StackWords(swZ, swMu) {
	if (swZ < 2) return "";
	swOut = "z stack, " + d2s(swZ, 0) + " slices";
	if (ZStepUm > 0) {
		swStep = StepText(ZStepUm);
		swOut = swOut + " " + swStep + " " + swMu + " apart";
	} else {
		swOut = swOut + ", their spacing not stated";
	}
	return swOut;
}

//"The image is a z stack, 34 slices 0.2 um apart", or "a time series, ...", or the representative image, from ImageWords and KindLine
function KindSentence() {
	ksWhat = toUpperCase(substring(ImageWords, 0, 1)) + substring(ImageWords, 1);
	ksLine = KindLine;
	if (startsWith(ksLine, "Time")) ksLine = "t" + substring(ksLine, 1);
	ksOut = ksWhat + " is a " + ksLine;
	return ksOut;
}

/* The result screen's line for image smIdx, a z stack: "Measured on slice 17
 * of 34, the sharpest". A z stack over time whose frames were matched, each on
 * its own sharpest slice: "Measured in each frame on its sharpest
 * slice: slice 17 of 34 in frame 1, slices 15 to 19 over the series". One
 * whose frame 1 alone was measured: "Measured on slice 17 of 34 in frame 1,
 * the sharpest"
 */
function SliceMeasuredWords(smIdx) {
	smAt = d2s(RecSliceAt[smIdx], 0) + " of " + d2s(RecSlices[smIdx], 0);
	smOut = "Measured on slice " + smAt + ", the sharpest";
	if (SeriesRun != 1) return smOut;
	smOut = "Measured on slice " + smAt + " in frame 1, the sharpest";
	if (RecSliceHi[smIdx] < 1) return smOut;
	smOut = "Measured in each frame on its sharpest slice: slice " + smAt + " in frame 1, " + FrameRangeWords(smIdx);
	return smOut;
}

//The slices image frIdx's frames were measured on, each its own sharpest: "slices 15 to 19 over the series", or "the same slice in every frame"
function FrameRangeWords(frIdx) {
	if (RecSliceLo[frIdx] == RecSliceHi[frIdx]) return "the same slice in every frame";
	frOut = "slices " + d2s(RecSliceLo[frIdx], 0) + " to " + d2s(RecSliceHi[frIdx], 0) + " over the series";
	return frOut;
}

//The channels a slice was picked over, in words: "channels 1 and 2", from ",1,2,". Split on one comma keeps the empty pieces, which are left out
function SliceSetWords(swsSet) {
	swsAll = split(swsSet, ",");
	swsParts = newArray(0);
	for (sws = 0; sws < swsAll.length; sws++) {
		if (swsAll[sws] != "") swsParts = Array.concat(swsParts, swsAll[sws]);
	}
	swsOut = "";
	for (sws = 0; sws < swsParts.length; sws++) {
		if (sws > 0) {
			if (sws == swsParts.length - 1) swsOut = swsOut + " and ";
			else swsOut = swsOut + ", ";
		}
		swsOut = swsOut + swsParts[sws];
	}
	if (swsParts.length == 1) return "channel " + swsOut;
	return "channels " + swsOut;
}

//Each scored channel's own sharpest slice, image shIdx: "Channel 1 (DAPI) 17, Channel 2 (GFP) 19"
function SharpestWords(shIdx) {
	shOut = "";
	for (sh = 0; sh < ChannelsDetected; sh++) {
		shAt = RecSharpest[shIdx * ChannelsDetected + sh];
		if (shAt < 1) continue;
		if (shOut != "") shOut = shOut + ", ";
		shWords = ChannelWords(sh + 1);
		shOut = shOut + shWords + " " + d2s(shAt, 0);
	}
	return shOut;
}

/* A shifts row's z stack columns, image scIdx: its slices and the slice
 * measured, each empty where there is none. "" in a run of flat images, whose
 * rows are 2D's. Each channel's own sharpest slice is in the record
 */
function StackColumns(scIdx) {
	if (StackRun != 1) return "";
	scA = CountCell(RecSlices[scIdx]);
	scB = CountCell(RecSliceAt[scIdx]);
	//An image not assessed was measured on no slice
	if (OffsetKind != "apply") {
		if (RecUsable[scIdx] != 1) scB = "";
	}
	scOut = "," + scA + "," + scB;
	return scOut;
}

//A count as a CSV cell, empty below 1
function CountCell(ccN) {
	if (ccN < 1) return "";
	ccOut = d2s(ccN, 0);
	return ccOut;
}

/* The record's lines on a z stack: what was read, the slice
 * measured and how it was picked, each scored channel's own sharpest slice,
 * which shows when the channels focus apart, and that every slice moved. A z
 * stack over time: one Kind line, each frame measured on its
 * own sharpest slice, the slice in frame 1 and the range over the frames, and
 * that drift along z is not corrected (Calculate offset measures frame 1
 * alone, Apply offset the drift only, none when kept), then SeriesRecordOne's
 * lines. "" for a flat image
 */
function StackRecordOne() {
	if (StackRun != 1) return "";
	sroKind = StackWords(StackSlices, "um");
	if (SeriesRun == 1) sroKind = StackSeriesWords(StackSlices, SeriesFrames, "um");
	sroOut = "Kind: " + sroKind + "\n";
	sroLateral = "  Every slice moved by its channel's shift, along x and y only\n";
	if (SeriesRun == 1) sroLateral = "  Every slice of a frame moved by that frame's moves, along x and y only\n";
	if (OffsetKind == "apply") {
		if (SeriesRun != 1) {
			sroOut = sroOut + "  Every slice moved by its channel's offset\n";
			return sroOut;
		}
		if (DriftKept == 1 || RecSliceAt[0] < 1) {
			sroOut = sroOut + sroLateral;
			return sroOut;
		}
	}
	sroSet = SliceSetWords(RecSliceSet[0]);
	sroAt = d2s(RecSliceAt[0], 0) + " of " + d2s(RecSlices[0], 0);
	sroAre = " are sharpest together";
	if (startsWith(sroSet, "channel ")) sroAre = " is sharpest";
	sroWhat = "  Measured on slice " + sroAt + ", where " + sroSet + sroAre + "\n";
	//A z stack over time: each frame on its own sharpest slice, the range its frames were measured on. Frame 1's alone when no other frame was matched
	sroZ = "";
	if (SeriesRun == 1) {
		sroWhat = "  Measured on slice " + sroAt + " of frame 1, where " + sroSet + sroAre + "\n";
		if (OffsetKind != "calculate") {
			if (RecSliceHi[0] > 0) {
				sroEach = "  Measured";
				if (OffsetKind == "apply") sroEach = "  The drift measured";
				sroWhat = sroEach + " in each frame on the slice where " + sroSet + sroAre + ": slice " + sroAt + " in frame 1, " + FrameRangeWords(0) + "\n";
				if (DriftKept != 1) sroZ = "  Drift along z is not corrected\n";
			}
		}
	}
	sroOut = sroOut + sroWhat;
	sroOut = sroOut + "  " + SLICE_RULE_WORDS + "\n";
	sroSharp = SharpestWords(0);
	sroSharpLine = "  Each channel's sharpest slice: " + sroSharp + "\n";
	if (SeriesRun == 1) sroSharpLine = "  Each channel's sharpest slice in frame 1: " + sroSharp + "\n";
	sroOut = sroOut + sroSharpLine;
	sroOut = sroOut + sroZ;
	if (OffsetKind != "calculate") {
		if (OffsetKind == "random" || SeriesRun == 1) sroOut = sroOut + sroLateral;
	}
	return sroOut;
}

/* The record's lines on a time series: what was read, how its
 * frames were matched and moved (SeriesHowWords), then the drift, what moved
 * each channel and the series' crop (SeriesLines). Calculate offset measures
 * frame 1 alone. "" for an image that is not one
 */
function SeriesRecordOne() {
	if (SeriesRun != 1) return "";
	sroKind = SeriesWords(SeriesFrames);
	sroOut = "Kind: t" + substring(sroKind, 1) + "\n";
	//A z stack over time has its Kind line from StackRecordOne
	if (StackRun == 1) sroOut = "";
	if (OffsetKind == "calculate") {
		sroOut = sroOut + "  Measured on frame 1. Calculate channel offset from beads does not match the other frames\n";
		return sroOut;
	}
	sroOut = sroOut + SeriesHowWords();
	sroOut = sroOut + "  Each frame's shifts are in " + FRAME_DRIFT_FILE + "\n";
	sroLines = SeriesLines(0, 1);
	sroOut = sroOut + sroLines;
	return sroOut;
}

/////////////////////////////// time series ///////////////////////////

/* A TIME SERIES IS REGISTERED TO TWO REFERENCES, each by MeasureOffset, unchanged. The drift: the reference
 * channel's frame t matched against its frame 1, never against the frame
 * before, which moves every channel of the frame. The channels: in every
 * frame, each channel matched against the reference channel of that frame, by
 * the kind of match decided on frame 1 (Per-image offset), or the stored
 * translation in every frame (Deterministic offset). Each plane moves once, by
 * the two added. A match is clear when its planes pass the structure gate, it
 * does not sit at the edge of the search range, and its candidate margin is
 * ShiftCandidateMargin or over. A frame whose match is not clear takes the
 * nearest clear frame's answer, the earlier on a tie, frame 1 a frame like the
 * others. Keep drift measures no drift and moves no frame by it. Frame 1
 * still decides the kind of match and, in Many images, the outlier review
 */

//The time series slots, per image, cleared. After AllocateRecommendations
function AllocateSeries() {
	afN = maxOf(1, PathCount);
	RecFrames = newArray(afN);
	DriftRow = newArray(afN);
	for (af = 0; af < afN; af++) DriftRow[af] = "";
	RecCropL = newArray(afN);
	RecCropR = newArray(afN);
	RecCropT = newArray(afN);
	RecCropB = newArray(afN);
	TallyReset();
}

//The series written's tally emptied, before any is written
function TallyReset() {
	tzN = maxOf(1, ChannelsDetected);
	TallyLoX = newArray(tzN);
	TallyHiX = newArray(tzN);
	TallyLoY = newArray(tzN);
	TallyHiY = newArray(tzN);
	TallySeen = newArray(tzN);
	TallyVaries = newArray(tzN);
	TallyChanFrames = newArray(tzN);
	TallyChanTaken = newArray(tzN);
	TallySeries = 0;
	TallyDriftAfter = 0;
	TallyDriftClear = 0;
	TallyDriftNone = 0;
	TallyDriftTotal = 0;
	TallyDriftStep = 0;
	TallyWarnN = 0;
	TallyWarnNames = "";
	TallyNoneNames = "";
	TallyWarnWords = "";
	TallyEdgeN = 0;
	TallyEdgeWords = "";
}

/* THE READ-BACK LINE for a time series, from its frame count swT and
 * FrameStepWords: "Time series, 120 frames 3.68 s apart", or "Time series, 120
 * frames, their interval not stated"
 */
function SeriesWords(swT) {
	swOut = "Time series, " + d2s(swT, 0) + " frames";
	if (FrameStepWords != "") {
		swOut = swOut + " " + FrameStepWords + " apart";
	} else {
		swOut = swOut + ", their interval not stated";
	}
	return swOut;
}

/* THE READ-BACK LINE for a z stack over time, from its slice and
 * frame counts sswZ and sswT, ZStepUm and FrameStepWords: "z stack over time,
 * 34 slices 0.2 um apart in each of 12 frames 30 s apart", the unit sswMu as
 * given, and what the file does not state said at the end
 */
function StackSeriesWords(sswZ, sswT, sswMu) {
	sswOut = "z stack over time, " + d2s(sswZ, 0) + " slices";
	if (ZStepUm > 0) {
		sswStep = StepText(ZStepUm);
		sswOut = sswOut + " " + sswStep + " " + sswMu + " apart";
	}
	sswOut = sswOut + " in each of " + d2s(sswT, 0) + " frames";
	if (FrameStepWords != "") {
		sswOut = sswOut + " " + FrameStepWords + " apart";
	}
	if (ZStepUm <= 0) {
		if (FrameStepWords == "") {
			sswOut = sswOut + ", their spacing and interval not stated";
		} else {
			sswOut = sswOut + ", the slice spacing not stated";
		}
	} else {
		if (FrameStepWords == "") sswOut = sswOut + ", the frame interval not stated";
	}
	return sswOut;
}

//The frame interval of the image showing, in seconds, 0 where it states none or in a unit not known here
function FrameIntervalSeconds() {
	fiV = Stack.getFrameInterval();
	if (isNaN(fiV)) return 0;
	if (fiV <= 0) return 0;
	Stack.getUnits(fiX, fiY, fiZ, fiTime, fiValue);
	fiU = toLowerCase(String.trim(fiTime));
	fiK = 0;
	if (fiU == "s" || fiU == "sec" || fiU == "second" || fiU == "seconds") fiK = 1;
	if (fiU == "ms" || fiU == "msec") fiK = 0.001;
	if (fiU == "min" || fiU == "minute" || fiU == "minutes") fiK = 60;
	if (fiU == "h" || fiU == "hr" || fiU == "hour" || fiU == "hours") fiK = 3600;
	fiOut = fiV * fiK;
	return fiOut;
}

/* THE FRAME INTERVAL IN WORDS, in the unit the file states:
 * "10 min", "3.68 s", "500 ms", "2 h", from the calibration of the image
 * showing. A unit not known here is given as the file states it. "" when the
 * file states no interval
 */
function FrameIntervalWords() {
	fwV = Stack.getFrameInterval();
	if (isNaN(fwV)) return "";
	if (fwV <= 0) return "";
	Stack.getUnits(fwX, fwY, fwZ, fwTime, fwValue);
	fwU = String.trim(fwTime);
	fwL = toLowerCase(fwU);
	if (fwL == "" || fwL == "s" || fwL == "sec" || fwL == "second" || fwL == "seconds") fwU = "s";
	if (fwL == "ms" || fwL == "msec") fwU = "ms";
	if (fwL == "min" || fwL == "minute" || fwL == "minutes") fwU = "min";
	if (fwL == "h" || fwL == "hr" || fwL == "hour" || fwL == "hours") fwU = "h";
	fwOut = StepText(fwV);
	fwOut = fwOut + " " + fwU;
	return fwOut;
}

/* AN IMAGEJ TIFF'S OWN FRAME INTERVAL. Bio-Formats reads an
 * ImageJ TIFF's finterval as seconds, or not at all, and drops its tunit, so a
 * series 10 min apart opened as 10 s apart or with no interval. The file's
 * description, read by ImageJ's own TIFF decoder, puts its finterval and tunit
 * back on the image just opened from ksPath, so the words say the file's
 * interval and the aligned copy keeps it. Any other file is left as
 * Bio-Formats read it
 */
function KeepStatedInterval(ksPath) {
	if (nImages < 1) return;
	ksOld = call("java.lang.System.setProperty", "channel.alignment.interval.path", ksPath);
	ksCode = "var r = '';\n"
		+ "try {\n"
		+ "  var p = String(Packages.java.lang.System.getProperty('channel.alignment.interval.path'));\n"
		+ "  if (/\\.tiff?$/i.test(p)) {\n"
		+ "    var f = new Packages.java.io.File(p);\n"
		+ "    var td = new Packages.ij.io.TiffDecoder(f.getParent() + Packages.java.io.File.separator, f.getName());\n"
		+ "    var fi = td.getTiffInfo();\n"
		+ "    if (fi != null && fi.length > 0 && fi[0].description != null) {\n"
		+ "      var d = '' + fi[0].description;\n"
		+ "      if (d.indexOf('ImageJ=') == 0) {\n"
		+ "        var mi = d.match(/(^|\\n)finterval=([^\\n]*)/);\n"
		+ "        var mu = d.match(/(^|\\n)tunit=([^\\n]*)/);\n"
		+ "        if (mi != null) r = mi[2] + '|' + (mu != null ? mu[2] : '');\n"
		+ "      }\n"
		+ "    }\n"
		+ "  }\n"
		+ "} catch (e) { r = ''; }\n"
		+ "r;";
	ksGot = eval("script", ksCode);
	if (ksGot == "") return;
	ksParts = split(ksGot, "|");
	ksV = parseFloat(String.trim(ksParts[0]));
	if (isNaN(ksV)) return;
	if (ksV <= 0) return;
	ksU = "sec";
	if (ksParts.length > 1) {
		if (String.trim(ksParts[1]) != "") ksU = String.trim(ksParts[1]);
	}
	Stack.setFrameInterval(ksV);
	Stack.setTUnit(ksU);
}

/* A TIME SERIES OPENED TO BE MEASURED becomes its frame 1, every channel,
 * named "Original Image", as a z stack becomes its slice (SlicePlane): the
 * measurement is only ever handed a plane. The series is kept open beside it
 * as "_TSeries" while KeepSeries is 1, for its frames' matches, and closed
 * otherwise. A z stack over time becomes the slice of its frame 1 that
 * SlicePlane picked (SharpestSlice), and is kept whole, each frame to be
 * matched on its own sharpest slice. A single frame is left
 * as it is. From OpenIndex, image fpIdx
 */
function FramePlane(fpIdx) {
	getDimensions(fpW, fpH, fpC, fpZ, fpT);
	if (fpT < 2) return;
	fpAt = 1;
	if (fpZ > 1) fpAt = SharpestSlice(fpIdx);
	rename("_TSeries");
	run("Select None");
	if (fpC > 1) {
		fpCut = "title=[Original Image] duplicate frames=1";
		if (fpZ > 1) fpCut = "title=[Original Image] duplicate slices=" + d2s(fpAt, 0) + " frames=1";
		run("Duplicate...", fpCut);
	} else {
		//One channel: frame 1 is the first plane, of a z stack over time its slice. No "duplicate" keyword: the current plane only
		Stack.setPosition(1, fpAt, 1);
		run("Duplicate...", "title=[Original Image]");
	}
	if (KeepSeries != 1) close("_TSeries");
	selectImage("Original Image");
}

/* The series in hand's slots for saT frames, cleared: every match unmeasured
 * (MATCH_NONE), each frame's answer its own, and each channel's part: the
 * reference channel, the stored offset under Deterministic offset, else not
 * aligned until its frames are matched (SeriesChannels)
 */
function SeriesAllocate(saT) {
	DriftT = saT;
	DriftX = newArray(saT);
	DriftY = newArray(saT);
	DriftSubX = newArray(saT);
	DriftSubY = newArray(saT);
	DriftHow = newArray(saT);
	DriftFrom = newArray(saT);
	for (sa = 0; sa < saT; sa++) {
		DriftHow[sa] = MATCH_NONE;
		DriftFrom[sa] = sa + 1;
	}
	saN = ChannelsDetected * saT;
	ChanX = newArray(saN);
	ChanY = newArray(saN);
	ChanSubX = newArray(saN);
	ChanSubY = newArray(saN);
	ChanMargin = newArray(saN);
	ChanHow = newArray(saN);
	ChanFrom = newArray(saN);
	for (sa = 0; sa < saN; sa++) {
		ChanHow[sa] = MATCH_NONE;
		ChanFrom[sa] = (sa % saT) + 1;
	}
	ChanRole = newArray(ChannelsDetected);
	for (sa = 0; sa < ChannelsDetected; sa++) {
		ChanRole[sa] = ROLE_NOT_ALIGNED;
		if (OffsetKind == "apply") ChanRole[sa] = ROLE_STORED;
		if (sa == ReferenceChannel - 1) ChanRole[sa] = ROLE_REFERENCE;
	}
}

/* THE SLICES A SERIES' FRAMES ARE MATCHED ON, image slIdx,
 * the series slTitle: each frame's own sharpest, by a z stack's rule, so the
 * plane measured follows the sample through focus. Frame 1's is the slice it
 * was measured on, the reference plane, picked here. Every other frame's is
 * picked when its matches first ask (FrameSlice), and kept for the series in
 * hand, so the drift and each frame's channels are matched on one plane per
 * frame, and a series picked over the same channels is not scored again. A
 * series of one slice: 1 in every frame. Nothing moves along z
 */
function SeriesSlices(slIdx, slTitle) {
	selectImage(slTitle);
	getDimensions(slW, slH, slC, slZ, slT);
	slSet = SliceChannels();
	slKey = d2s(slIdx, 0) + "/" + d2s(slZ, 0) + "/" + d2s(slT, 0) + "/" + slSet;
	if (slKey == FrameSliceKey) return;
	FrameSliceKey = slKey;
	FrameSliceIdx = slIdx;
	FrameSliceSet = slSet;
	FrameSliceAt = newArray(slT);
	RecSliceLo[slIdx] = 0;
	RecSliceHi[slIdx] = 0;
	if (slZ < 2) {
		for (sl = 0; sl < slT; sl++) FrameSliceAt[sl] = 1;
		return;
	}
	slAt = FrameSlice(1);
}

/* The slice frame fsTi (from 1) of the series in hand is matched on, picked
 * the first time it is asked, on the series showing: frame 1's the slice it
 * was measured on (SharpestSlice), every other frame's its own sharpest
 * (SharpestInFrame). Each pick widens the image's range (RecSliceLo,
 * RecSliceHi)
 */
function FrameSlice(fsTi) {
	fsAt = FrameSliceAt[fsTi - 1];
	if (fsAt > 0) return fsAt;
	if (fsTi == 1) {
		fsAt = SharpestSlice(FrameSliceIdx);
	} else {
		fsAt = SharpestInFrame(FrameSliceIdx, fsTi, FrameSliceSet);
	}
	FrameSliceAt[fsTi - 1] = fsAt;
	if (RecSliceLo[FrameSliceIdx] < 1 || fsAt < RecSliceLo[FrameSliceIdx]) RecSliceLo[FrameSliceIdx] = fsAt;
	if (fsAt > RecSliceHi[FrameSliceIdx]) RecSliceHi[FrameSliceIdx] = fsAt;
	return fsAt;
}

//The structure tile image stIdx's frame 1 was measured with, else the image showing's own, else the smallest
function SeriesTile(stIdx) {
	stTile = RecTileSize[stIdx];
	if (stTile < 1) stTile = computeTileSize(TILE_TARGET_UM, TILE_MIN_PX);
	if (stTile < 1) stTile = TILE_MIN_PX;
	return stTile;
}

//"" when image srIdx's reference channel passed the structure gate on frame 1, else why its series cannot be aligned
function SeriesReferenceWhy(srIdx) {
	srSlot = srIdx * ChannelsDetected + ReferenceChannel - 1;
	if (RecScore[srSlot] >= STRUCTURE_MIN) return "";
	srOut = "Too little structure in the reference channel's frame 1 to match its frames to";
	return srOut;
}

/* THE DRIFT of the series dsTitle, image dsIdx: the reference channel's frames
 * 2 on matched against its frame 1 (DriftChannel). The series' slots are
 * cleared first (SeriesAllocate), and Keep drift measures nothing. Returns "",
 * or why the series cannot be aligned: the reference channel's frame 1 has too
 * little structure. dsHead is the readout's first lines
 */
function DriftSeries(dsIdx, dsTitle, dsHead) {
	selectImage(dsTitle);
	getDimensions(dsW, dsH, dsC, dsZ, dsT);
	SeriesAllocate(dsT);
	if (DriftKept == 1) return "";
	//A z stack over time: each frame on its own sharpest slice
	SeriesSlices(dsIdx, dsTitle);
	dsTile = SeriesTile(dsIdx);
	DriftStep = -1;
	dsOk = DriftChannel(ReferenceChannel - 1, dsTitle, dsT, dsTile, dsHead);
	if (dsOk == 1) return "";
	dsWhy = "Too little structure in the reference channel's frame 1 to match its frames to";
	return dsWhy;
}

/* THE DRIFT'S MATCHES, channel dcC of the series dcTitle, dcT frames. Its
 * frame 1 is cut alone (_df_ref), and gated by StructureScore on the tile
 * dcTile, as FluoroMAP's DriftMeasureSeries gates it, and is its own answer, 0.
 * Then each frame t is cut (_df_mov), gated the same way, and matched against
 * frame 1 by MeasureOffset, its maximum taken: a channel against itself is
 * structure matching structure. A z stack over time's planes are each
 * frame's own sharpest slice (FrameSlice), frame 1's the reference plane.
 * Each answer is kept with how clear it is
 * (MatchHow), and a frame whose match is not clear takes the nearest clear
 * frame's (MatchFill). The channel is read at its own plane (ActualChannel).
 * Returns 1, or 0 when frame 1 fails the gate, or the image does not hold the
 * channel, and nothing is stored
 */
function DriftChannel(dcC, dcTitle, dcT, dcTile, dcHead) {
	//A channel the image does not hold is never read
	if (channelPosition[dcC] < 1) return 0;
	dcPos = ActualChannel(dcC + 1);
	selectImage(dcTitle);
	dcAt = FrameSlice(1);
	Stack.setPosition(dcPos, dcAt, 1);
	run("Select None");
	//No "duplicate" keyword: the current plane only
	run("Duplicate...", "title=_df_ref");
	dcGate = StructureScore("_df_ref", dcTile);
	if (dcGate[0] < STRUCTURE_MIN) {
		close("_df_ref");
		return 0;
	}
	DriftHow[0] = MATCH_CLEAR;
	for (dcTi = 2; dcTi <= dcT; dcTi++) {
		DriftProgress(dcHead, dcTi - 2, dcT - 1);
		dcSlot = dcTi - 1;
		selectImage(dcTitle);
		dcAt = FrameSlice(dcTi);
		Stack.setPosition(dcPos, dcAt, dcTi);
		run("Select None");
		run("Duplicate...", "title=_df_mov");
		dcScore = StructureScore("_df_mov", dcTile);
		DriftHow[dcSlot] = MATCH_GATE;
		if (dcScore[0] >= STRUCTURE_MIN) {
			MeasureOffset("_df_ref", "_df_mov");
			DriftX[dcSlot] = offsetX;
			DriftY[dcSlot] = offsetY;
			DriftSubX[dcSlot] = offsetSubX;
			DriftSubY[dcSlot] = offsetSubY;
			DriftHow[dcSlot] = MatchHow(offsetAtEdge, offsetMargin);
		}
		close("_df_mov");
	}
	close("_df_ref");
	MatchFill(DriftX, DriftY, DriftSubX, DriftSubY, DriftHow, DriftFrom, 0, dcT);
	return 1;
}

/* BOTH KINDS CLEAR, IN DIFFERENT PLACES: when the
 * maximum and the minimum correlation are each one clear shift, off the search
 * edge, and they sit more than KINDS_APART_PX apart, neither is a real
 * alignment, since one offset cannot be both the best overlap and the best gap
 * filling. Measured on 5,621 matches: both
 * kinds clear on 14, all of them wrong maximum answers on BBBC006 and all of
 * them apart, and on no right answer. Whole pixels, as ChoiceCandidate's 1.5 px
 */
function KindsApart(kaBe, kaBm, kaBx, kaBy, kaGe, kaGm, kaGx, kaGy) {
	if (kaBe == 1) return 0;
	if (kaGe == 1) return 0;
	if (kaBm < ShiftCandidateMargin) return 0;
	if (kaGm < ShiftCandidateMargin) return 0;
	kaD = sqrt((kaBx - kaGx) * (kaBx - kaGx) + (kaBy - kaGy) * (kaBy - kaGy));
	if (kaD > KINDS_APART_PX) return 1;
	//Both clear within KINDS_APART_PX: the two kinds agree, and nothing changes
	return 0;
}
//KindsApart on a measured slot's two kinds; 0 for a slot the structure gate stopped
function KindsApartSlot(ksSlot) {
	if (RecGate[ksSlot] != "") return 0;
	ksOut = KindsApart(RecBe[ksSlot], RecBm[ksSlot], RecBx[ksSlot], RecBy[ksSlot], RecGe[ksSlot], RecGm[ksSlot], RecGx[ksSlot], RecGy[ksSlot]);
	return ksOut;
}

//How clear a match is whose planes passed the structure gate: at the edge of the search range, two likely shifts (a candidate margin under ShiftCandidateMargin), or clear
function MatchHow(mhEdge, mhMargin) {
	if (mhEdge == 1) return MATCH_EDGE;
	if (mhMargin < ShiftCandidateMargin) return MATCH_TWO;
	return MATCH_CLEAR;
}

/* Each frame of the fT slots from fBase whose match is not clear takes the
 * nearest clear frame's answer, the earlier on a tie, and the frame it came
 * from. With no clear frame at all, every frame takes the first's: frame 1's
 * answer as decided. Arrays are passed by reference, so the drift's slots and
 * each channel's are filled alike
 */
function MatchFill(fX, fY, fSx, fSy, fHow, fFrom, fBase, fT) {
	for (mfTi = 0; mfTi < fT; mfTi++) {
		if (fHow[fBase + mfTi] == MATCH_CLEAR) continue;
		mfAt = -1;
		mfD = 1;
		while (mfAt < 0 && mfD < fT) {
			mfLo = mfTi - mfD;
			mfHi = mfTi + mfD;
			if (mfLo >= 0) {
				if (fHow[fBase + mfLo] == MATCH_CLEAR) mfAt = mfLo;
			}
			if (mfAt < 0 && mfHi < fT) {
				if (fHow[fBase + mfHi] == MATCH_CLEAR) mfAt = mfHi;
			}
			mfD++;
		}
		if (mfAt < 0) mfAt = 0;
		fX[fBase + mfTi] = fX[fBase + mfAt];
		fY[fBase + mfTi] = fY[fBase + mfAt];
		fSx[fBase + mfTi] = fSx[fBase + mfAt];
		fSy[fBase + mfTi] = fSy[fBase + mfAt];
		fFrom[fBase + mfTi] = mfAt + 1;
	}
}

/* EACH FRAME'S CHANNELS, Per-image offset, the series scTitle, image
 * scIdx. A channel is matched (ROLE_MATCHED) when the image holds it and the
 * reference, each read at its own plane, when it has a kind and passed
 * the structure gate on frame 1, and, when scKnown is 1, when its frame 1 answer
 * is applied (AppliedByMeasure): Many images knows that here, Single image
 * only after the result screen. Frame 1's answer is the 2D measurement's of
 * the kind chosen (AssessImage). In every frame from 2 on, each is matched
 * against the reference channel of the same frame by MeasureOffset, its kind
 * the one decided on frame 1 (ChannelMode), both planes gated by
 * StructureScore on frame 1's tile, of a z stack over time on that frame's
 * own sharpest slice (FrameSlice). Each answer is kept with its candidate
 * margin and how clear it is, then a frame whose match is not clear takes the
 * nearest clear frame's (MatchFill). scHead is the readout's first lines
 */
function SeriesChannels(scIdx, scTitle, scHead, scKnown) {
	scT = DriftT;
	scRef = ReferenceChannel - 1;
	//The reference's plane, and whether the image holds it
	scRefPos = ActualChannel(scRef + 1);
	scRefHeld = 1;
	if (scRef >= 0) {
		if (channelPosition[scRef] < 1) scRefHeld = 0;
	}
	scList = newArray(0);
	for (sc = 0; sc < ChannelsDetected; sc++) {
		if (ChanRole[sc] == ROLE_REFERENCE) continue;
		ChanRole[sc] = ROLE_NOT_ALIGNED;
		scSlot = scIdx * ChannelsDetected + sc;
		if (CorrectedChannel[sc] != 1) continue;
		//A channel the image does not hold is never read, nor matched to a reference it does not hold: left not aligned
		if (scRefHeld == 0) continue;
		if (channelPosition[sc] < 1) continue;
		if (RecGate[scSlot] != "") continue;
		scMode = ChannelMode[sc];
		if (scMode != "bright" && scMode != "gaps") continue;
		if (scKnown == 1) {
			if (AppliedByMeasure(RecReason[scSlot]) != 1) continue;
		}
		ChanRole[sc] = ROLE_MATCHED;
		scList = Array.concat(scList, sc);
		scK = sc * scT;
		if (scMode == "gaps") {
			ChanX[scK] = RecGx[scSlot];
			ChanY[scK] = RecGy[scSlot];
			ChanSubX[scK] = RecGsx[scSlot];
			ChanSubY[scK] = RecGsy[scSlot];
			ChanMargin[scK] = RecGm[scSlot];
			ChanHow[scK] = MatchHow(RecGe[scSlot], RecGm[scSlot]);
			if (ChanHow[scK] == MATCH_CLEAR) {
				if (KindsApartSlot(scSlot) == 1) ChanHow[scK] = MATCH_KINDS;
			}
		} else {
			ChanX[scK] = RecBx[scSlot];
			ChanY[scK] = RecBy[scSlot];
			ChanSubX[scK] = RecBsx[scSlot];
			ChanSubY[scK] = RecBsy[scSlot];
			ChanMargin[scK] = RecBm[scSlot];
			ChanHow[scK] = MatchHow(RecBe[scSlot], RecBm[scSlot]);
			if (ChanHow[scK] == MATCH_CLEAR) {
				if (KindsApartSlot(scSlot) == 1) ChanHow[scK] = MATCH_KINDS;
			}
		}
	}
	scN = scList.length;
	if (scN < 1) return;
	scTile = SeriesTile(scIdx);
	SeriesSlices(scIdx, scTitle);
	DriftStep = -1;
	for (scTi = 2; scTi <= scT; scTi++) {
		DriftProgress(scHead, (scTi - 2) * scN, (scT - 1) * scN);
		selectImage(scTitle);
		scAt = FrameSlice(scTi);
		Stack.setPosition(scRefPos, scAt, scTi);
		run("Select None");
		//No "duplicate" keyword: the current plane only
		run("Duplicate...", "title=_fc_ref");
		scRefScore = StructureScore("_fc_ref", scTile);
		for (scJ = 0; scJ < scN; scJ++) {
			sc = scList[scJ];
			scK = sc * scT + scTi - 1;
			ChanHow[scK] = MATCH_GATE;
			if (scRefScore[0] < STRUCTURE_MIN) continue;
			scPos = ActualChannel(sc + 1);
			selectImage(scTitle);
			Stack.setPosition(scPos, scAt, scTi);
			run("Select None");
			run("Duplicate...", "title=_fc_mov");
			scScore = StructureScore("_fc_mov", scTile);
			if (scScore[0] >= STRUCTURE_MIN) {
				MeasureOffset("_fc_ref", "_fc_mov");
				if (ChannelMode[sc] == "gaps") {
					ChanX[scK] = gapX;
					ChanY[scK] = gapY;
					ChanSubX[scK] = gapSubX;
					ChanSubY[scK] = gapSubY;
					ChanMargin[scK] = gapMargin;
					ChanHow[scK] = MatchHow(gapAtEdge, gapMargin);
					if (ChanHow[scK] == MATCH_CLEAR) {
						if (KindsApart(offsetAtEdge, offsetMargin, offsetX, offsetY, gapAtEdge, gapMargin, gapX, gapY) == 1) ChanHow[scK] = MATCH_KINDS;
					}
				} else {
					ChanX[scK] = offsetX;
					ChanY[scK] = offsetY;
					ChanSubX[scK] = offsetSubX;
					ChanSubY[scK] = offsetSubY;
					ChanMargin[scK] = offsetMargin;
					ChanHow[scK] = MatchHow(offsetAtEdge, offsetMargin);
					if (ChanHow[scK] == MATCH_CLEAR) {
						if (KindsApart(offsetAtEdge, offsetMargin, offsetX, offsetY, gapAtEdge, gapMargin, gapX, gapY) == 1) ChanHow[scK] = MATCH_KINDS;
					}
				}
			}
			close("_fc_mov");
		}
		close("_fc_ref");
	}
	for (scJ = 0; scJ < scN; scJ++) {
		sc = scList[scJ];
		MatchFill(ChanX, ChanY, ChanSubX, ChanSubY, ChanHow, ChanFrom, sc * scT, scT);
	}
}

//The matches' readout: dpHead, then the share of the frames matched, rewritten each 5%
function DriftProgress(dpHead, dpSeen, dpTotal) {
	if (dpTotal < 1) return;
	dpStep = floor(dpSeen * 20 / dpTotal);
	if (dpStep == DriftStep) return;
	dpFirst = 0;
	if (DriftStep < 0) dpFirst = 1;
	DriftStep = dpStep;
	print("\\Clear");
	print(dpHead);
	print(d2s(dpStep * 5, 0) + "% of frames matched");
	if (dpFirst == 1) PlaceLogWindow();
}

/* THE SERIES IN HAND'S MATCHES AS TEXT, to be read back (DriftUnpack): its
 * frames, Keep drift, each channel's part, then per frame the drift, whole and
 * sub-pixel (to 6 decimals), how it was found and the frame whose answer it
 * holds, then per channel and frame the channel's match the same, with its
 * candidate margin. Every move is made from the text read back
 */
function DriftPack() {
	dkOut = d2s(DriftT, 0) + "|" + d2s(DriftKept, 0) + "|";
	for (dk = 0; dk < ChannelsDetected; dk++) {
		if (dk > 0) dkOut = dkOut + ",";
		dkOut = dkOut + d2s(ChanRole[dk], 0);
	}
	dkOut = dkOut + "|";
	for (dk = 0; dk < DriftT; dk++) {
		if (dk > 0) dkOut = dkOut + ";";
		dkOut = dkOut + d2s(DriftX[dk], 0) + "," + d2s(DriftY[dk], 0) + "," + d2s(DriftSubX[dk], 6) + "," + d2s(DriftSubY[dk], 6) + "," + d2s(DriftHow[dk], 0) + "," + d2s(DriftFrom[dk], 0);
	}
	dkOut = dkOut + "|";
	dkN = ChannelsDetected * DriftT;
	for (dk = 0; dk < dkN; dk++) {
		if (dk > 0) dkOut = dkOut + ";";
		dkOut = dkOut + d2s(ChanX[dk], 0) + "," + d2s(ChanY[dk], 0) + "," + d2s(ChanSubX[dk], 6) + "," + d2s(ChanSubY[dk], 6) + "," + d2s(ChanMargin[dk], 6) + "," + d2s(ChanHow[dk], 0) + "," + d2s(ChanFrom[dk], 0);
	}
	return dkOut;
}

//The frames the matches as text hold, -1 when they do not read as matches for this run's channels
function DriftPackFrames(dfText) {
	dfParts = split(dfText, "|");
	if (dfParts.length != 5) return -1;
	dfT = parseInt(dfParts[0]);
	if (isNaN(dfT)) return -1;
	if (dfT < 2) return -1;
	dfRo = split(dfParts[2], ",");
	if (dfRo.length != ChannelsDetected) return -1;
	dfD = split(dfParts[3], ";");
	if (dfD.length != dfT) return -1;
	dfE = split(dfParts[4], ";");
	if (dfE.length != ChannelsDetected * dfT) return -1;
	return dfT;
}

//The matches as text (DriftPack) into DriftT, DriftKept, ChanRole and the Drift and Chan slots: 1, or 0 when they do not read
function DriftUnpack(duText) {
	duT = DriftPackFrames(duText);
	if (duT < 2) return 0;
	duParts = split(duText, "|");
	duKept = parseInt(duParts[1]);
	if (isNaN(duKept)) return 0;
	duRo = split(duParts[2], ",");
	duD = split(duParts[3], ";");
	duE = split(duParts[4], ";");
	SeriesAllocate(duT);
	DriftKept = duKept;
	for (du = 0; du < ChannelsDetected; du++) {
		ChanRole[du] = parseInt(duRo[du]);
		if (isNaN(ChanRole[du])) return 0;
	}
	for (du = 0; du < duT; du++) {
		duV = split(duD[du], ",");
		if (duV.length != 6) return 0;
		DriftX[du] = parseInt(duV[0]);
		DriftY[du] = parseInt(duV[1]);
		DriftSubX[du] = parseFloat(duV[2]);
		DriftSubY[du] = parseFloat(duV[3]);
		DriftHow[du] = parseInt(duV[4]);
		DriftFrom[du] = parseInt(duV[5]);
		if (isNaN(DriftX[du]) || isNaN(DriftY[du]) || isNaN(DriftSubX[du]) || isNaN(DriftSubY[du]) || isNaN(DriftHow[du]) || isNaN(DriftFrom[du])) return 0;
	}
	duN = ChannelsDetected * duT;
	for (du = 0; du < duN; du++) {
		duV = split(duE[du], ",");
		if (duV.length != 7) return 0;
		ChanX[du] = parseInt(duV[0]);
		ChanY[du] = parseInt(duV[1]);
		ChanSubX[du] = parseFloat(duV[2]);
		ChanSubY[du] = parseFloat(duV[3]);
		ChanMargin[du] = parseFloat(duV[4]);
		ChanHow[du] = parseInt(duV[5]);
		ChanFrom[du] = parseInt(duV[6]);
		if (isNaN(ChanX[du]) || isNaN(ChanY[du]) || isNaN(ChanSubX[du]) || isNaN(ChanSubY[du]) || isNaN(ChanMargin[du]) || isNaN(ChanHow[du]) || isNaN(ChanFrom[du])) return 0;
	}
	return 1;
}

//1 when channel saC of the series in hand, image saIdx, moves by its own match in each frame: matched, and its frame 1 answer applied
function SeriesApplied(saIdx, saC) {
	if (ChanRole[saC] != ROLE_MATCHED) return 0;
	saSlot = saIdx * ChannelsDetected + saC;
	if (AppliedByMeasure(RecReason[saSlot]) != 1) return 0;
	return 1;
}

/* EACH PLANE'S MOVE in a series, image smIdx, from the matches in hand
 * (DriftUnpack): its frame's drift plus its channel's match in that frame,
 * added once. Align to integer: the drift's whole pixels plus the match's own,
 * the 2D answer, so within a frame the move between two channels is exactly
 * the 2D whole-pixel answer. Align to decimal: the two sub-pixel parts added,
 * to the thousandth. Deterministic offset keeps the stored offset exactly: the
 * drift's whole pixels plus it, or in decimal its sub-pixel shift plus it.
 * Keep drift adds no drift. A channel that does not move by its own match (the
 * reference, one not aligned) moves by the drift alone. Frame 1's move becomes
 * the shift the channel is recorded as moved by (MoveX, LeftX), as frame 1 can
 * take another frame's answer. Then the series' own crop, the same on every
 * frame: from the left the largest move right, from the right the largest
 * move left, the top and bottom alike, rounded up, or each its whole pixels
 * plus 2 when a move is part of a pixel, past the edge band where ImageJ's
 * Bicubic is bilinear (as FillMoves). Into SeriesMoveX and SeriesMoveY, slot c
 * * T + t - 1, and RecCropL, RecCropR, RecCropT and RecCropB
 */
function SeriesMoves(smIdx) {
	smN = ChannelsDetected * DriftT;
	SeriesMoveX = newArray(smN);
	SeriesMoveY = newArray(smN);
	smL = 0;
	smR = 0;
	smTop = 0;
	smB = 0;
	smEdge = 0;
	for (smC = 0; smC < ChannelsDetected; smC++) {
		smSlot = smIdx * ChannelsDetected + smC;
		smOn = SeriesApplied(smIdx, smC);
		for (smTi = 0; smTi < DriftT; smTi++) {
			smD = smC * DriftT + smTi;
			PlaneMove(smIdx, smC, smTi, smOn);
			smX = PlaneX;
			smY = PlaneY;
			SeriesMoveX[smD] = smX;
			SeriesMoveY[smD] = smY;
			if (smX > smL) smL = smX;
			if (0 - smX > smR) smR = 0 - smX;
			if (smY > smTop) smTop = smY;
			if (0 - smY > smB) smB = 0 - smY;
			if (smX != round(smX)) smEdge = 1;
			if (smY != round(smY)) smEdge = 1;
		}
		if (smOn == 1) {
			smF = smC * DriftT;
			MoveX[smSlot] = SeriesMoveX[smF];
			MoveY[smSlot] = SeriesMoveY[smF];
			LeftX[smSlot] = 0;
			LeftY[smSlot] = 0;
			if (Sampling != "subpixel") {
				LeftX[smSlot] = ChanSubX[smF] - ChanX[smF];
				LeftY[smSlot] = ChanSubY[smF] - ChanY[smF];
			}
			LeftKnown[smSlot] = 1;
		}
	}
	RecCropL[smIdx] = -floor(-smL);
	RecCropR[smIdx] = -floor(-smR);
	RecCropT[smIdx] = -floor(-smTop);
	RecCropB[smIdx] = -floor(-smB);
	if (smEdge == 1) {
		RecCropL[smIdx] = floor(smL) + 2;
		RecCropR[smIdx] = floor(smR) + 2;
		RecCropT[smIdx] = floor(smTop) + 2;
		RecCropB[smIdx] = floor(smB) + 2;
	}
}

/* ONE PLANE'S MOVE in a series: channel
 * pmC in frame pmTi (from 0) of image pmIdx, by its frame's drift and, when
 * pmOn is 1, its own match in that frame, from the matches in hand. Into
 * PlaneX and PlaneY. SeriesMoves moves by it, and the result screen's crop
 * is worked out from it (SeriesExtent)
 */
function PlaneMove(pmIdx, pmC, pmTi, pmOn) {
	pmSlot = pmIdx * ChannelsDetected + pmC;
	pmD = pmC * DriftT + pmTi;
	pmDx = 0;
	pmDy = 0;
	pmDsx = 0;
	pmDsy = 0;
	if (DriftKept != 1) {
		pmDx = DriftX[pmTi];
		pmDy = DriftY[pmTi];
		pmDsx = DriftSubX[pmTi];
		pmDsy = DriftSubY[pmTi];
	}
	if (OffsetKind == "apply") {
		if (Sampling == "subpixel") {
			PlaneX = round((pmDsx + MoveX[pmSlot]) * 1000) / 1000;
			PlaneY = round((pmDsy + MoveY[pmSlot]) * 1000) / 1000;
		} else {
			PlaneX = pmDx + MoveX[pmSlot];
			PlaneY = pmDy + MoveY[pmSlot];
		}
	} else {
		pmCx = 0;
		pmCy = 0;
		pmCsx = 0;
		pmCsy = 0;
		if (pmOn == 1) {
			pmCx = ChanX[pmD];
			pmCy = ChanY[pmD];
			pmCsx = ChanSubX[pmD];
			pmCsy = ChanSubY[pmD];
		}
		if (Sampling == "subpixel") {
			PlaneX = round((pmDsx + pmCsx) * 1000) / 1000;
			PlaneY = round((pmDsy + pmCsy) * 1000) / 1000;
		} else {
			PlaneX = WholeOf(pmDsx) + pmCx;
			PlaneY = WholeOf(pmDsy) + pmCy;
		}
	}
}

/* The crop a series' moves call for, as SeriesMoves crops: channel
 * ceC of image ceIdx moved by its own match (ceOn 1) or by the drift alone
 * (0), over every frame. A spec: from the left, right, top and bottom, the
 * largest move that way, and 1 when any move is part of a pixel
 */
function SeriesExtent(ceIdx, ceC, ceOn) {
	ceL = 0;
	ceR = 0;
	ceT = 0;
	ceB = 0;
	ceE = 0;
	for (ceTi = 0; ceTi < DriftT; ceTi++) {
		PlaneMove(ceIdx, ceC, ceTi, ceOn);
		if (PlaneX > ceL) ceL = PlaneX;
		if (0 - PlaneX > ceR) ceR = 0 - PlaneX;
		if (PlaneY > ceT) ceT = PlaneY;
		if (0 - PlaneY > ceB) ceB = 0 - PlaneY;
		if (PlaneX != round(PlaneX)) ceE = 1;
		if (PlaneY != round(PlaneY)) ceE = 1;
	}
	ceOut = "[" + d2s(ceL, 3) + ", " + d2s(ceR, 3) + ", " + d2s(ceT, 3) + ", " + d2s(ceB, 3) + ", " + d2s(ceE, 0) + "]";
	return ceOut;
}

//"" when the series image scIdx, its crop in hand, leaves a plane to write, else why not, from its width and height
function SeriesCropRefusal(scIdx, scW, scH) {
	scSmall = 0;
	if (scW <= RecCropL[scIdx] + RecCropR[scIdx]) scSmall = 1;
	if (scH <= RecCropT[scIdx] + RecCropB[scIdx]) scSmall = 1;
	if (scSmall == 0) return "";
	scOut = "Too small for its moves: " + d2s(scW, 0) + " x " + d2s(scH, 0) + " px, cropped by " + d2s(RecCropL[scIdx], 0) + ", " + d2s(RecCropR[scIdx], 0) + ", " + d2s(RecCropT[scIdx], 0) + " and " + d2s(RecCropB[scIdx], 0) + " px from the left, right, top and bottom";
	return scOut;
}

/* A shifts row's series column, image scIdx: its frames, empty for an image
 * that is not a series. "" in a run of no series, whose rows are 2D's. Each
 * frame's moves are in Frame drift.csv
 */
function SeriesColumns(scIdx) {
	if (SeriesRun != 1) return "";
	scA = CountCell(RecFrames[scIdx]);
	scOut = "," + scA;
	return scOut;
}

/* FRAME DRIFT.CSV, a row per channel and frame of the series in
 * hand, image wfIdx, added to the file in the details folder: the image, as
 * the shifts file names it, the drift to the thousandth (what brings the
 * frame onto the reference channel's frame 1, +x right, +y down) and where it
 * came from, the channel's match against the reference channel of that frame
 * to the thousandth with its candidate margin (blank where its planes failed
 * the structure gate) and where it came from (under
 * Deterministic offset the stored offset), the move made, the two added
 * (SeriesMoves), and the slice the frame was measured on, empty for a series
 * without z slices (FrameSliceCell)
 */
function WriteFrameDrift(wfName, wfSeries, wfIdx) {
	wfPath = DetailsDir + FRAME_DRIFT_FILE;
	if (!File.exists(wfPath)) File.append(FRAME_DRIFT_HEADER, wfPath);
	wfQ = CsvField(wfName);
	wfOut = "";
	wfDriftClear = 0;
	if (DriftKept != 1) wfDriftClear = MatchClearCount(DriftHow, 1, DriftT - 1);
	for (wfC = 0; wfC < ChannelsDetected; wfC++) {
		wfSlot = wfIdx * ChannelsDetected + wfC;
		wfOn = SeriesApplied(wfIdx, wfC);
		wfClear = MatchClearCount(ChanHow, wfC * DriftT, DriftT);
		for (wfTi = 0; wfTi < DriftT; wfTi++) {
			wfD = wfC * DriftT + wfTi;
			wfDx = "";
			wfDy = "";
			if (DriftKept != 1) {
				wfDx = Fixed(DriftSubX[wfTi], 3);
				wfDy = Fixed(DriftSubY[wfTi], 3);
			}
			wfMx = "";
			wfMy = "";
			wfMm = "";
			if (wfOn == 1) {
				wfMx = Fixed(ChanSubX[wfD], 3);
				wfMy = Fixed(ChanSubY[wfD], 3);
				if (ChanHow[wfD] != MATCH_GATE) wfMm = Fixed(ChanMargin[wfD], 3);
			}
			if (ChanRole[wfC] == ROLE_STORED) {
				wfMx = ShiftText(MoveX[wfSlot]);
				wfMy = ShiftText(MoveY[wfSlot]);
			}
			wfMs = MatchSourceWords(wfC, wfTi, wfOn, wfClear);
			if (wfOut != "") wfOut = wfOut + "\n";
			wfOut = wfOut + wfQ + "," + d2s(wfSeries + 1, 0) + "," + d2s(wfC + 1, 0) + "," + d2s(wfTi + 1, 0) + "," + wfDx + "," + wfDy + "," + CsvField(DriftSourceWords(wfTi, wfDriftClear)) + "," + wfMx + "," + wfMy + "," + wfMm + "," + CsvField(wfMs) + "," + ShiftText(SeriesMoveX[wfD]) + "," + ShiftText(SeriesMoveY[wfD]) + "," + FrameSliceCell(wfIdx, wfTi);
		}
	}
	File.append(wfOut, wfPath);
	SeriesTally(wfIdx, wfName);
}

/* A series written, added to the tally, from its matches in hand and
 * its moves (SeriesMoves): image tyIdx, named tyName as the shifts file names
 * it
 */
function SeriesTally(tyIdx, tyName) {
	TallySeries++;
	tyWarn = ShareWarnLines(tyIdx);
	if (tyWarn != "") TallyWarnWords = tyWarn;
	//At the edge of the search range, whatever the share
	tyEdge = EdgeWarnLines(tyIdx);
	if (tyEdge != "") {
		TallyEdgeN++;
		TallyEdgeWords = tyEdge;
	}
	//Counted apart: a series that took another frame's answer on more than half its frames, and a series whose drift is not corrected. A series can be both
	if (SeriesTookMost(tyIdx) == 1) {
		TallyWarnN++;
		if (TallyWarnN <= 20) {
			if (TallyWarnNames != "") TallyWarnNames = TallyWarnNames + ", ";
			TallyWarnNames = TallyWarnNames + tyName;
		}
	}
	if (DriftKept != 1) {
		tyClear = MatchClearCount(DriftHow, 1, DriftT - 1);
		if (tyClear == 0) {
			TallyDriftNone++;
			if (TallyDriftNone <= 20) {
				if (TallyNoneNames != "") TallyNoneNames = TallyNoneNames + ", ";
				TallyNoneNames = TallyNoneNames + tyName;
			}
		} else {
			TallyDriftAfter = TallyDriftAfter + DriftT - 1;
			TallyDriftClear = TallyDriftClear + tyClear;
			tyL = DriftLargest();
			if (tyL[0] > TallyDriftStep) TallyDriftStep = tyL[0];
			if (tyL[2] > TallyDriftTotal) TallyDriftTotal = tyL[2];
		}
	}
	for (tyC = 0; tyC < ChannelsDetected; tyC++) {
		tyD = tyC * DriftT;
		for (tyTi = 0; tyTi < DriftT; tyTi++) {
			tyX = SeriesMoveX[tyD + tyTi];
			tyY = SeriesMoveY[tyD + tyTi];
			if (TallySeen[tyC] != 1) {
				TallySeen[tyC] = 1;
				TallyLoX[tyC] = tyX;
				TallyHiX[tyC] = tyX;
				TallyLoY[tyC] = tyY;
				TallyHiY[tyC] = tyY;
			}
			if (tyX < TallyLoX[tyC]) TallyLoX[tyC] = tyX;
			if (tyX > TallyHiX[tyC]) TallyHiX[tyC] = tyX;
			if (tyY < TallyLoY[tyC]) TallyLoY[tyC] = tyY;
			if (tyY > TallyHiY[tyC]) TallyHiY[tyC] = tyY;
			if (tyX != SeriesMoveX[tyD]) TallyVaries[tyC] = 1;
			if (tyY != SeriesMoveY[tyD]) TallyVaries[tyC] = 1;
		}
		if (SeriesApplied(tyIdx, tyC) == 1) {
			TallyChanFrames[tyC] = TallyChanFrames[tyC] + DriftT;
			TallyChanTaken[tyC] = TallyChanTaken[tyC] + MatchTakenCount(ChanHow, ChanFrom, tyD, DriftT);
		}
	}
}

/* The lines a series' plot and end message warn with, on its matches
 * in hand, image shIdx: the drift, and each channel moved by its own match,
 * when more than half its frames after frame 1 took another frame's answer,
 * or none was clear. "" when none did
 */
function ShareWarnLines(shIdx) {
	shAfter = DriftT - 1;
	if (shAfter < 1) return "";
	shOut = "";
	if (DriftKept != 1) {
		shClear = MatchClearCount(DriftHow, 1, shAfter);
		if (shClear == 0) {
			shOut = "The drift was clear on no frame after frame 1, so it is not corrected";
		} else if (2 * (shAfter - shClear) > shAfter) {
			shOut = "The drift was clear on " + d2s(shClear, 0) + " of " + d2s(shAfter, 0) + " frames after frame 1. The other " + d2s(shAfter - shClear, 0) + " took the nearest clear frame's answer";
		}
	}
	for (shC = 0; shC < ChannelsDetected; shC++) {
		if (SeriesApplied(shIdx, shC) != 1) continue;
		shClear = MatchClearCount(ChanHow, shC * DriftT + 1, shAfter);
		if (2 * (shAfter - shClear) <= shAfter) continue;
		shWords = ChannelWords(shC + 1);
		shLine = shWords + " was clear on " + d2s(shClear, 0) + " of " + d2s(shAfter, 0) + " frames after frame 1. The other " + d2s(shAfter - shClear, 0) + " took the nearest clear frame's answer";
		if (shClear == 0) {
			shLine = shWords + " was clear on no frame after frame 1, so each took frame 1's answer";
			if (ChanHow[shC * DriftT] != MATCH_CLEAR) shLine = shWords + " was clear on no frame, so frame 1's answer stands in every frame";
		}
		if (shOut != "") shOut = shOut + "\n";
		shOut = shOut + shLine;
	}
	return shOut;
}

/* The lines the end window warns with on a series at the edge of the search
 * range, on its matches in hand, image egIdx: the drift, and each
 * channel moved by its own match, when one of its frames sat at the edge of
 * the search range and frames took another frame's answer, whatever their
 * share. A drift with no clear frame is not corrected, which ShareWarnLines
 * says. "" when none did
 */
function EdgeWarnLines(egIdx) {
	egOut = "";
	egRange = d2s(OffsetSearchRange, 0);
	if (DriftKept != 1) {
		egEdge = DriftEdgeCount();
		egClear = MatchClearCount(DriftHow, 1, DriftT - 1);
		egTaken = MatchTakenCount(DriftHow, DriftFrom, 0, DriftT);
		if (egEdge > 0 && egClear > 0 && egTaken > 0) {
			egOut = "The drift reached the edge of the " + egRange + " px search range, and " + CountWords(egTaken, "frame", "frames") + " took the nearest clear frame's answer: " + MatchTakenList(DriftHow, DriftFrom, 0, DriftT);
		}
	}
	for (egC = 0; egC < ChannelsDetected; egC++) {
		if (SeriesApplied(egIdx, egC) != 1) continue;
		egEdge = 0;
		for (egTi = 0; egTi < DriftT; egTi++) {
			if (ChanHow[egC * DriftT + egTi] == MATCH_EDGE) egEdge++;
		}
		if (egEdge == 0) continue;
		egTaken = MatchTakenCount(ChanHow, ChanFrom, egC * DriftT, DriftT);
		if (egTaken == 0) continue;
		egWords = ChannelWords(egC + 1);
		egLine = egWords + " reached the edge of the " + egRange + " px search range, and " + CountWords(egTaken, "frame", "frames") + " took the nearest clear frame's answer: " + MatchTakenList(ChanHow, ChanFrom, egC * DriftT, DriftT);
		//No clear frame: frame 1's answer stands in every frame, as ShareWarnLines says
		egClear = MatchClearCount(ChanHow, egC * DriftT, DriftT);
		if (egClear == 0) egLine = egWords + " reached the edge of the " + egRange + " px search range";
		if (egOut != "") egOut = egOut + "\n";
		egOut = egOut + egLine;
	}
	return egOut;
}

/* How to widen the search range, for wgWhat, "them" or "it": on the
 * channel screen, or the Search range in Program settings in Deterministic
 * offset, which has no channel screen (README, The search range)
 */
function WiderRangeWords(wgWhat) {
	wgOut = "To measure " + wgWhat + ", widen the search range on the channel screen";
	if (OffsetKind == "apply") wgOut = "To measure " + wgWhat + ", widen the Search range in Program settings";
	return wgOut;
}

/* 1 when series stIdx, its matches in hand, took another frame's answer on
 * more than half its frames after frame 1: its drift, corrected, or a
 * channel moved by its own match. A drift not corrected for want of a clear
 * frame took no answer, and is counted apart (TallyDriftNone)
 */
function SeriesTookMost(stIdx) {
	stAfter = DriftT - 1;
	if (stAfter < 1) return 0;
	if (DriftKept != 1) {
		stClear = MatchClearCount(DriftHow, 1, stAfter);
		if (stClear > 0) {
			if (2 * (stAfter - stClear) > stAfter) return 1;
		}
	}
	for (stC = 0; stC < ChannelsDetected; stC++) {
		if (SeriesApplied(stIdx, stC) != 1) continue;
		stClear = MatchClearCount(ChanHow, stC * DriftT + 1, stAfter);
		if (2 * (stAfter - stClear) > stAfter) return 1;
	}
	return 0;
}

//The plot's warn on the series matched before it is shown: each one's ShareWarnLines, from its matches as kept. "" when none warns
function SeriesShareWarn() {
	sqOut = "";
	for (sq = 0; sq < PathCount; sq++) {
		if (DriftRow[sq] == "") continue;
		sqOk = DriftUnpack(DriftRow[sq]);
		if (sqOk != 1) continue;
		sqLines = ShareWarnLines(sq);
		if (sqLines == "") continue;
		if (sqOut != "") sqOut = sqOut + "\n";
		sqOut = sqOut + sqLines;
	}
	return sqOut;
}

/* The summary's line on the drift of the series written: kept, not
 * corrected for want of a clear frame, or corrected, with the frames after
 * frame 1 clear and those that took the nearest clear frame's answer, and its
 * largest total and step over the series
 */
function TallyDriftWords() {
	if (DriftKept == 1) return "The drift: not corrected, Drift correction not chosen. No frame moved by it";
	if (TallyDriftAfter < 1) {
		tdOut = "The drift: not corrected, no frame after frame 1 matched clearly";
		if (TallySeries > 1) tdOut = tdOut + " in any series";
		return tdOut;
	}
	tdOver = "";
	if (TallySeries > 1) tdOver = " over " + CountWords(TallySeries - TallyDriftNone, "series", "series");
	if (TallyDriftClear == TallyDriftAfter) {
		tdOut = "The drift: corrected, clear on every frame after frame 1" + tdOver;
	} else {
		tdOut = "The drift: corrected. Clear on " + d2s(TallyDriftClear, 0) + " of the " + d2s(TallyDriftAfter, 0) + " frames after frame 1" + tdOver + ", the other " + d2s(TallyDriftAfter - TallyDriftClear, 0) + " took the nearest clear frame's answer";
	}
	//Of the drift as corrected, a frame that took another frame's answer at that answer
	tdAs = ". As corrected, its largest total ";
	if (TallyDriftClear < TallyDriftAfter) tdAs = ". As corrected, each frame at the answer it took, its largest total ";
	tdOut = tdOut + tdAs + d2s(TallyDriftTotal, 1) + " px and largest step " + d2s(TallyDriftStep, 1) + " px";
	if (TallyDriftNone > 0) tdOut = tdOut + ". Not corrected in " + CountWords(TallyDriftNone, "series", "series") + ", no frame after frame 1 matched clearly";
	return tdOut;
}

//A channel's whole move over the series' frames, when a frame's differs from frame 1's: "x -6 to 3, y -8 to 4 px over the frames". "" when none does
function TallyRangeWords(twC) {
	if (TallySeries < 1) return "";
	if (TallyVaries[twC] != 1) return "";
	twOut = "x " + RangeText(TallyLoX[twC], TallyHiX[twC]) + ", y " + RangeText(TallyLoY[twC], TallyHiY[twC]) + " px over the frames";
	return twOut;
}

//A lowest and highest move in words: "-6 to 3", or the one value when they are equal
function RangeText(rtLo, rtHi) {
	rtOut = ShiftText(rtLo);
	if (rtHi != rtLo) rtOut = rtOut + " to " + ShiftText(rtHi);
	return rtOut;
}

/* Frame drift.csv's slice measured, frame fcTi (from 0) of image fcIdx:
 * empty for a series without z slices. Frame 1's is the slice it was measured
 * on, every other frame's the one its matches were made on (FrameSlice),
 * empty where none was
 */
function FrameSliceCell(fcIdx, fcTi) {
	if (RecSlices[fcIdx] < 2) return "";
	//Assigned first: a function's text returned straight from return is read as a number
	if (fcTi == 0) {
		fcOut = CountCell(RecSliceAt[fcIdx]);
		return fcOut;
	}
	if (FrameSliceIdx != fcIdx) return "";
	if (fcTi >= FrameSliceAt.length) return "";
	fcOut = CountCell(FrameSliceAt[fcTi]);
	return fcOut;
}

//Why a match is not clear, in words: too little structure, at the search edge, two likely shifts, or both kinds clear in different places
function MatchWhyWords(mwHow) {
	if (mwHow == MATCH_EDGE) return "at the search edge";
	if (mwHow == MATCH_TWO) return "two likely shifts";
	if (mwHow == MATCH_KINDS) return "both kinds clear, in different places";
	return "too little structure";
}

//Where frame dsTi's drift (from 0) came from, as Frame drift.csv says it. dsClear: the drift's clear frames after frame 1, with none "Not corrected"
function DriftSourceWords(dsTi, dsClear) {
	if (DriftKept == 1) return "Kept";
	if (dsTi == 0) return "Frame 1";
	dsHow = DriftHow[dsTi];
	if (dsHow == MATCH_CLEAR) return "Measured";
	if (dsClear == 0) return "Not corrected";
	dsOut = "Nearest clear frame " + d2s(DriftFrom[dsTi], 0) + ", " + MatchWhyWords(dsHow);
	return dsOut;
}

//Where channel msC's match in frame msTi (from 0) came from, as Frame drift.csv says it. msOn: it moves by its own match. msClear: its clear frames
function MatchSourceWords(msC, msTi, msOn, msClear) {
	if (ChanRole[msC] == ROLE_REFERENCE) return "Reference channel";
	if (ChanRole[msC] == ROLE_STORED) return "Stored offset";
	//Drift correction alone moves every channel by the drift
	if (msOn != 1 && DriftOnly == 1) return "Moved by the drift alone";
	if (msOn != 1) return "Not aligned";
	msHow = ChanHow[msC * DriftT + msTi];
	if (msHow == MATCH_CLEAR) return "Measured";
	if (msClear == 0) {
		msOut = "Frame 1's answer, no clear frame, " + MatchWhyWords(msHow);
		return msOut;
	}
	msOut = "Nearest clear frame " + d2s(ChanFrom[msC * DriftT + msTi], 0) + ", " + MatchWhyWords(msHow);
	return msOut;
}

//The clear matches among the ccT slots of ccHow from ccBase
function MatchClearCount(ccHow, ccBase, ccT) {
	ccN = 0;
	for (cc = 0; cc < ccT; cc++) {
		if (ccHow[ccBase + cc] == MATCH_CLEAR) ccN++;
	}
	return ccN;
}

/* How many of the ncT slots of ncHow from ncBase took another frame's answer:
 * not clear, and filled from another frame, as ncFrom says. Frame 1
 * keeping its own answer, when no frame is clear, took none
 */
function MatchTakenCount(ncHow, ncFrom, ncBase, ncT) {
	ncN = 0;
	for (nc = 0; nc < ncT; nc++) {
		if (ncHow[ncBase + nc] == MATCH_CLEAR) continue;
		if (ncFrom[ncBase + nc] == nc + 1) continue;
		ncN++;
	}
	return ncN;
}

//The frames among the nlT slots of nlHow from nlBase that took another frame's answer, as nlFrom says, in words: "frames 3, 5 and 9", the first 20 and how many more
function MatchTakenList(nlHow, nlFrom, nlBase, nlT) {
	nlParts = newArray(0);
	for (nlTi = 0; nlTi < nlT; nlTi++) {
		if (nlHow[nlBase + nlTi] == MATCH_CLEAR) continue;
		if (nlFrom[nlBase + nlTi] == nlTi + 1) continue;
		nlParts = Array.concat(nlParts, d2s(nlTi + 1, 0));
	}
	nlN = nlParts.length;
	nlShow = minOf(nlN, 20);
	nlOut = "";
	for (nl = 0; nl < nlShow; nl++) {
		if (nl > 0) {
			if (nl == nlN - 1) nlOut = nlOut + " and ";
			else nlOut = nlOut + ", ";
		}
		nlOut = nlOut + nlParts[nl];
	}
	if (nlN > nlShow) nlOut = nlOut + " and " + d2s(nlN - nlShow, 0) + " more";
	if (nlN == 1) {
		nlOut = "frame " + nlOut;
		return nlOut;
	}
	nlOut = "frames " + nlOut;
	return nlOut;
}

//The drift's frames from 2 on whose match sat at the edge of the search range
function DriftEdgeCount() {
	deN = 0;
	if (DriftKept == 1) return 0;
	for (deTi = 1; deTi < DriftT; deTi++) {
		if (DriftHow[deTi] == MATCH_EDGE) deN++;
	}
	return deN;
}

/* THE DRIFT'S LARGEST STEP, from the drift in hand as applied, frame by
 * frame: its size in px, the frame it ends at (the step lies between that frame
 * and the one before), then its largest total in px and the frame it is at
 */
function DriftLargest() {
	dlStep = 0;
	dlAt = 2;
	dlTotal = 0;
	dlTotalAt = 1;
	for (dl = 1; dl < DriftT; dl++) {
		dlDx = DriftSubX[dl] - DriftSubX[dl - 1];
		dlDy = DriftSubY[dl] - DriftSubY[dl - 1];
		dlS = sqrt(dlDx * dlDx + dlDy * dlDy);
		if (dlS > dlStep) {
			dlStep = dlS;
			dlAt = dl + 1;
		}
		dlV = sqrt(DriftSubX[dl] * DriftSubX[dl] + DriftSubY[dl] * DriftSubY[dl]);
		if (dlV > dlTotal) {
			dlTotal = dlV;
			dlTotalAt = dl + 1;
		}
	}
	dlOut = newArray(dlStep, dlAt, dlTotal, dlTotalAt);
	return dlOut;
}

//The drift in a line: kept, not corrected for want of a clear frame, or its largest step, the frames it lies between, and its largest total
function DriftLargestWords() {
	if (DriftKept == 1) return "The drift is not corrected, Drift correction not chosen";
	dwClear = MatchClearCount(DriftHow, 1, DriftT - 1);
	if (dwClear == 0) return "No frame's drift matched clearly, so the drift is not corrected";
	dwL = DriftLargest();
	dwOut = "The drift's largest step: " + d2s(dwL[0], 1) + " px, between frames " + d2s(dwL[1] - 1, 0) + " and " + d2s(dwL[1], 0);
	//A step beside a frame that took another frame's answer is of the drift as corrected
	dwA = dwL[1] - 2;
	dwB = dwL[1] - 1;
	dwTook = 0;
	if (DriftHow[dwA] != MATCH_CLEAR) dwTook = dwTook + 1;
	if (DriftHow[dwB] != MATCH_CLEAR) dwTook = dwTook + 2;
	if (dwTook == 1) dwOut = dwOut + ". Frame " + d2s(dwA + 1, 0) + " took frame " + d2s(DriftFrom[dwA], 0) + "'s answer, so this is the step as corrected";
	if (dwTook == 2) dwOut = dwOut + ". Frame " + d2s(dwB + 1, 0) + " took frame " + d2s(DriftFrom[dwB], 0) + "'s answer, so this is the step as corrected";
	if (dwTook == 3) dwOut = dwOut + ". Frames " + d2s(dwA + 1, 0) + " and " + d2s(dwB + 1, 0) + " took other frames' answers, so this is the step as corrected";
	dwOut = dwOut + ". Its largest total: " + d2s(dwL[2], 1) + " px, at frame " + d2s(dwL[3], 0);
	return dwOut;
}

/* The record's lines on how a run's series were matched and moved:
 * the drift, corrected or kept, the channels, and the move. A series
 * with one channel is drift only. Not for Calculate offset, which measures
 * frame 1 alone
 */
function SeriesHowWords() {
	if (OneChannelSeries == 1) {
		hwOut = "  One channel: drift only, with no channel to align it to\n  The drift: every frame matched to its frame 1, never to the frame before\n";
		return hwOut;
	}
	//Drift correction alone on several channels: none aligned, every one moved by the drift
	if (DriftOnly == 1) {
		hwOut = "  Drift correction alone: no channel aligned, every channel moved by the drift: " + DriftMovedWords() + "\n  The drift: every frame matched to the reference channel's frame 1, never to the frame before\n";
		return hwOut;
	}
	hwOut = "  The drift: every frame matched to the reference channel's frame 1, never to the frame before, moving every channel of the frame\n";
	if (DriftKept == 1) hwOut = "  The drift: not corrected, Drift correction not chosen. No frame moved by it\n";
	if (OffsetKind == "apply") {
		hwOut = hwOut + "  The channels: the stored offset in every frame\n";
	} else {
		hwOut = hwOut + "  The channels: in every frame each matched to the reference channel of that frame, by the kind chosen on frame 1\n";
	}
	if (DriftKept == 1) {
		hwOut = hwOut + "  Each plane moved once, by its channel's move in that frame\n";
	} else {
		hwOut = hwOut + "  Each plane moved once, by its frame's drift and its channel's move in that frame added\n";
	}
	return hwOut;
}

/* The result screen's lines on a series, image smIdx, from its matches as kept
 * (DriftRow): measured on frame 1 of how many, the drift's largest total and
 * step, as corrected when the step lies beside a frame that took another
 * frame's answer, and per channel matched how many frames took another
 * frame's, and whether frame 1 did. A channel clear in every frame has no line
 */
function SeriesMeasuredWords(smIdx) {
	smOut = "Measured on frame 1 of " + d2s(RecFrames[smIdx], 0);
	if (DriftRow[smIdx] == "") return smOut;
	smOk = DriftUnpack(DriftRow[smIdx]);
	if (smOk != 1) return smOut;
	smDrift = "Drift is not corrected";
	if (DriftKept != 1) {
		smClear = MatchClearCount(DriftHow, 1, DriftT - 1);
		smDrift = "Drift is not corrected: no frame matched clearly";
		if (smClear > 0) {
			smL = DriftLargest();
			smA = smL[1] - 2;
			smB = smL[1] - 1;
			smDrift = "Largest drift " + d2s(smL[2], 1) + " px, at frame " + d2s(smL[3], 0) + ". Largest step " + d2s(smL[0], 1) + " px, frames " + d2s(smL[1] - 1, 0) + " to " + d2s(smL[1], 0);
			if (DriftHow[smA] != MATCH_CLEAR || DriftHow[smB] != MATCH_CLEAR) smDrift = smDrift + ", as corrected";
		}
	}
	smOut = smOut + "\n" + smDrift;
	for (smC = 0; smC < ChannelsDetected; smC++) {
		if (ChanRole[smC] != ROLE_MATCHED) continue;
		smClear = MatchClearCount(ChanHow, smC * DriftT, DriftT);
		smTaken = MatchTakenCount(ChanHow, ChanFrom, smC * DriftT, DriftT);
		smWords = ChannelWords(smC + 1);
		smTake = " frames use another frame's shift";
		if (smTaken == 1) smTake = " frames uses another frame's shift";
		smLine = smWords + ": " + d2s(smTaken, 0) + " of " + d2s(DriftT, 0) + smTake;
		smFirst = ChanHow[smC * DriftT];
		if (smFirst == MATCH_CLEAR && smTaken == 0) continue;
		if (smFirst != MATCH_CLEAR) {
			if (smClear == 0) smLine = smWords + ": no frame matched clearly, so every frame uses frame 1's shift";
			else smLine = smLine + ". If aligned, frame 1 uses frame " + d2s(ChanFrom[smC * DriftT], 0) + "'s (" + MatchWhyWords(smFirst) + ")";
		}
		smOut = smOut + "\n" + smLine;
	}
	return smOut;
}

/* The record's lines on one series, image slIdx, from its matches
 * as kept (DriftRow): the drift corrected or kept and the channel it was
 * measured on, its largest step, its frames that took another frame's
 * answer, and those at the edge of the search range with what may measure
 * them, then per channel what moved it and the frames that took
 * another frame's answer, then, when slCrop is 1, the series' crop. "" when it
 * has none
 */
function SeriesLines(slIdx, slCrop) {
	if (DriftRow[slIdx] == "") return "";
	slOk = DriftUnpack(DriftRow[slIdx]);
	if (slOk != 1) return "";
	slOut = "";
	if (DriftKept == 1) {
		slOut = slOut + "  Drift: kept, no frame moved by it\n";
	} else {
		slTaken = DriftT - 1 - MatchClearCount(DriftHow, 1, DriftT - 1);
		if (slTaken == DriftT - 1) {
			slOut = slOut + "  Drift: measured on " + ChannelWords(ReferenceChannel) + ". " + DriftLargestWords() + "\n";
		} else {
			slOut = slOut + "  Drift: corrected, measured on " + ChannelWords(ReferenceChannel) + "\n";
			slOut = slOut + "  " + DriftLargestWords() + "\n";
			if (slTaken > 0) slOut = slOut + "  The drift: " + CountWords(slTaken, "frame", "frames") + " took the nearest clear frame's answer: " + MatchTakenList(DriftHow, DriftFrom, 0, DriftT) + "\n";
		}
		slEdge = DriftEdgeCount();
		//With the end window's advice on widening the range
		if (slEdge > 0) {
			slWider = "them";
			if (slEdge == 1) slWider = "it";
			slOut = slOut + "  " + CountWords(slEdge, "frame's", "frames'") + " drift sat at the edge of the " + d2s(OffsetSearchRange, 0) + " px search range. " + WiderRangeWords(slWider) + "\n";
		}
	}
	for (sl = 0; sl < ChannelsDetected; sl++) {
		slWords = ChannelWords(sl + 1);
		slRole = ChanRole[sl];
		slOn = SeriesApplied(slIdx, sl);
		if (slRole == ROLE_REFERENCE) {
			slLine = slWords + ": the reference channel";
		} else if (slRole == ROLE_STORED) {
			slLine = slWords + ": the stored offset in every frame";
		} else if (slOn != 1) {
			slLine = slWords + ": not aligned";
			if (DriftOnly == 1) slLine = slWords + ": moved by the drift alone";
		} else {
			slClear = MatchClearCount(ChanHow, sl * DriftT, DriftT);
			slLine = slWords + ": matched to the reference channel in every frame, every frame clear";
			if (slClear == 0) {
				slLine = slWords + ": matched to the reference channel in every frame. No frame matched clearly, so frame 1's answer stands in every frame";
			} else if (slClear < DriftT) {
				slTook = MatchTakenCount(ChanHow, ChanFrom, sl * DriftT, DriftT);
				slLine = slWords + ": matched to the reference channel in every frame. " + CountWords(slTook, "frame", "frames") + " took the nearest clear frame's answer: " + MatchTakenList(ChanHow, ChanFrom, sl * DriftT, DriftT);
				if (ChanHow[sl * DriftT] != MATCH_CLEAR) slLine = slLine + ". Frame 1 took frame " + d2s(ChanFrom[sl * DriftT], 0) + "'s, its own " + MatchWhyWords(ChanHow[sl * DriftT]);
			}
		}
		slOut = slOut + "  " + slLine + "\n";
	}
	if (slCrop == 1) slOut = slOut + "  Crop: " + d2s(RecCropL[slIdx], 0) + " px from the left, " + d2s(RecCropR[slIdx], 0) + " from the right, " + d2s(RecCropT[slIdx], 0) + " from the top and " + d2s(RecCropB[slIdx], 0) + " from the bottom, the largest move each way, the same on every frame\n";
	return slOut;
}

///////////////////////// the search range ///////////////////////////////

//"" when a search range as typed is a whole number of pixels, 1 or more, else the words that refuse it
function SearchRangeRefusal(srText) {
	srT = String.trim("" + srText);
	if (!matches(srT, "[0-9]+")) return "Enter the search range in whole pixels, such as 100";
	srV = parseInt(srT);
	if (srV < 1) return "The search range must be 1 px or more";
	return "";
}

/////////////////////////// the offsets plot /////////////////////////////

//A number to so many decimals, never shown as -0 however it rounds
function Fixed(fxV, fxD) {
	fxOut = d2s(fxV, fxD);
	fxZero = d2s(0, fxD);
	if (fxOut == "-" + fxZero) fxOut = fxZero;
	return fxOut;
}

//1 when a channel's result words say the measuring path applied its shift on the image
function AppliedByMeasure(abReason) {
	if (abReason == "Recommended") return 1;
	if (abReason == "No offset detected") return 1;
	if (abReason == "Aligned at review") return 1;
	if (abReason == "Aligned") return 1;
	return 0;
}

//A shift's whole pixels: rounded half away from zero, and never -0
function WholeOf(wfV) {
	wfW = floor(abs(wfV) + 0.5);
	if (wfV < 0) wfW = -wfW;
	if (wfW == 0) return 0;
	return wfW;
}

//How far from the median nine images in ten lie, px
function Spread90(spXs, spYs, spMx, spMy) {
	spN = spXs.length;
	if (spN < 1) return 0;
	spD = newArray(spN);
	for (sp = 0; sp < spN; sp++) {
		spDx = spXs[sp] - spMx;
		spDy = spYs[sp] - spMy;
		spD[sp] = sqrt(spDx * spDx + spDy * spDy);
	}
	Array.sort(spD);
	spK = -floor(-0.9 * spN) - 1;
	if (spK < 0) spK = 0;
	return spD[spK];
}

/* Per channel, the shifts the measuring path applies, from the images it
 * applies them on (AppliedByMeasure): how many, the sub-pixel median, its
 * whole pixels and the spread. Into SumN, SumSx, SumSy, SumX, SumY, SumSpread
 */
function SummarizeShifts() {
	SumN = newArray(ChannelsDetected);
	SumSx = newArray(ChannelsDetected);
	SumSy = newArray(ChannelsDetected);
	SumX = newArray(ChannelsDetected);
	SumY = newArray(ChannelsDetected);
	SumSpread = newArray(ChannelsDetected);
	SumLx = newArray(ChannelsDetected);
	SumLy = newArray(ChannelsDetected);
	for (ss = 0; ss < ChannelsDetected; ss++) {
		ssXs = newArray(PathCount);
		ssYs = newArray(PathCount);
		ssLx = newArray(PathCount);
		ssLy = newArray(PathCount);
		ssN = 0;
		for (si = 0; si < PathCount; si++) {
			if (RecUsable[si] != 1) continue;
			ssSlot = si * ChannelsDetected + ss;
			if (AppliedByMeasure(RecReason[ssSlot]) == 0) continue;
			ssXs[ssN] = RecSubX[ssSlot];
			ssYs[ssN] = RecSubY[ssSlot];
			ssLx[ssN] = LeftX[ssSlot];
			ssLy[ssN] = LeftY[ssSlot];
			ssN++;
		}
		SumN[ss] = ssN;
		if (ssN == 0) continue;
		ssXs = Array.trim(ssXs, ssN);
		ssYs = Array.trim(ssYs, ssN);
		ssLx = Array.trim(ssLx, ssN);
		ssLy = Array.trim(ssLy, ssN);
		SumLx[ss] = MedianOf(ssLx);
		SumLy[ss] = MedianOf(ssLy);
		SumSx[ss] = MedianOf(ssXs);
		SumSy[ss] = MedianOf(ssYs);
		SumX[ss] = WholeOf(SumSx[ss]);
		SumY[ss] = WholeOf(SumSy[ss]);
		SumSpread[ss] = Spread90(ssXs, ssYs, SumSx[ss], SumSy[ss]);
	}
}

/* Calculate offset's offset per channel: a channel aligned on any image takes
 * its median's whole pixels, the rest 0, 0, and each its role. Into SaveX,
 * SaveY and SaveRole
 */
function SavedOffsets() {
	SaveX = newArray(ChannelsDetected);
	SaveY = newArray(ChannelsDetected);
	SaveRole = newArray(ChannelsDetected);
	for (so = 0; so < ChannelsDetected; so++) {
		SaveRole[so] = "Not aligned";
		if (ChannelIsBrightfield(so + 1) == 1) SaveRole[so] = "Brightfield";
		if ((so + 1) == ReferenceChannel) SaveRole[so] = "Reference";
		if (SaveRole[so] != "Not aligned") continue;
		if (SumN[so] < 1) continue;
		SaveRole[so] = "Aligned";
		SaveX[so] = SumX[so];
		SaveY[so] = SumY[so];
	}
}

/* A channel's points, a JavaScript array: the sub-pixel shift of each image
 * the path applies it on, in x or y. Built in the string buffer, so a large
 * set is not copied once per image
 */
function ChannelPoints(cpC, cpAxis) {
	String.resetBuffer;
	String.append("[");
	cpN = 0;
	for (cp = 0; cp < PathCount; cp++) {
		if (RecUsable[cp] != 1) continue;
		cpSlot = cp * ChannelsDetected + cpC;
		if (AppliedByMeasure(RecReason[cpSlot]) == 0) continue;
		if (cpN > 0) String.append(",");
		cpV = RecSubX[cpSlot];
		if (cpAxis == "y") cpV = RecSubY[cpSlot];
		String.append(d2s(cpV, 3));
		cpN++;
	}
	String.append("]");
	cpOut = String.buffer;
	return cpOut;
}

/* The plot's spec for Offsets windows.js and Offsets plot.js: every channel
 * but the reference and brightfield, its points, median and whole pixels.
 * Panel B's kind. Apply offset's is PlotSpecApply's
 */
function PlotSpec() {
	if (OffsetKind == "apply") {
		psApply = PlotSpecApply();
		return psApply;
	}
	psKind = "random";
	psButtons = "['Apply offsets', 'Cancel']";
	psNote = "";
	psWarn = "";
	if (OffsetKind == "calculate") {
		psKind = "calculate";
		psButtons = "['Save offsets', 'Cancel']";
		psNote = "Each channel's median is saved";
		if (PathCount == 1) psNote = "Each channel's shift is saved";
		//Calculate offset measures a series on its frame 1
		if (SeriesRun == 1) psNote = psNote + ", measured on frame 1";
		psWarn = WARN_SAME;
		if (AnyAligned() == 0) {
			psButtons = "['Finish', 'Cancel']";
			psNote = "No channel was aligned, so there are no offsets to save";
			psWarn = "";
		}
	}
	//A series whose drift or a channel took another frame's answer on more than half its frames
	if (PlotShareWarn != "") {
		if (psWarn != "") psWarn = "\n" + psWarn;
		psWarn = PlotShareWarn + psWarn;
	}
	//A series' shifts here are its frame 1's, and each frame's are written to Frame drift.csv
	if (SeriesRun == 1) {
		if (OffsetKind == "random" && DriftOnly == 0) psNote = "Shifts on frame 1. Every frame's are saved in " + FRAME_DRIFT_FILE;
		//Drift correction alone: every channel moved by the drift, which is in Frame drift.csv. One channel moves by its own
		if (DriftOnly == 1) {
			psNote = "All channels move with " + ChannelWords(ReferenceChannel) + "'s drift, saved in " + FRAME_DRIFT_FILE;
			if (ChannelsDetected == 1) psNote = "Each frame's drift is saved in " + FRAME_DRIFT_FILE;
		}
	}
	psImages = 0;
	for (ps = 0; ps < PathCount; ps++) {
		if (RecUsable[ps] == 1) psImages++;
	}
	psCh = "";
	for (ps = 0; ps < ChannelsDetected; ps++) {
		//Drift correction alone shifts no channel against another
		if (DriftOnly == 1) continue;
		if ((ps + 1) == ReferenceChannel) continue;
		if (ChannelIsBrightfield(ps + 1) == 1) continue;
		psXs = ChannelPoints(ps, "x");
		psYs = ChannelPoints(ps, "y");
		if (psCh != "") psCh = psCh + ", ";
		psCh = psCh + "{c: " + d2s(ps + 1, 0) + ", label: " + JsQuote(ChannelWords(ps + 1)) + ", xs: " + psXs + ", ys: " + psYs;
		psCh = psCh + ", mx: " + d2s(SumSx[ps], 4) + ", my: " + d2s(SumSy[ps], 4) + ", wx: " + d2s(SumX[ps], 0) + ", wy: " + d2s(SumY[ps], 0) + ", n: " + d2s(SumN[ps], 0) + "}";
	}
	psOut = "{title: " + JsQuote(ProgramName) + ", note: " + JsQuote(psNote) + ", warn: " + JsQuote(psWarn);
	psOut = psOut + ", kind: '" + psKind + "', reference: " + JsQuote(ChannelWords(ReferenceChannel)) + ", images: " + d2s(psImages, 0);
	psOut = psOut + ", channels: [" + psCh + "], buttons: " + psButtons + ", scripted: ''}";
	return psOut;
}

/* Apply offset's plot: the offset each channel is moved by, a ring, and, when
 * the offsets came from a saved folder holding its log, the points of the run
 * that calculated them with their median. Every channel but the reference,
 * as Apply offset moves every one
 */
function PlotSpecApply() {
	paNote = "";
	//A series: each frame's drift is measured as it is written
	if (SeriesRun == 1) {
		if (DriftKept != 1) paNote = "Each frame's drift is added as the image is saved";
	}
	if (RunLog != "") {
		if (paNote != "") paNote = paNote + "\n";
		if (RunImages == 1) paNote = paNote + "The cross is the image the offsets were calculated from";
		if (RunImages != 1) paNote = paNote + "The points are the " + d2s(RunImages, 0) + " images the offsets were calculated from";
	}
	paCh = "";
	for (pa = 0; pa < ChannelsDetected; pa++) {
		if ((pa + 1) == ReferenceChannel) continue;
		paXs = "[]";
		paYs = "[]";
		paN = 0;
		paMx = TransX[pa];
		paMy = TransY[pa];
		if (RunLog != "") {
			paN = RunN[pa];
			if (paN > 0) {
				paXs = RunXs[pa];
				paYs = RunYs[pa];
				paMx = RunMx[pa];
				paMy = RunMy[pa];
			}
		}
		if (paCh != "") paCh = paCh + ", ";
		paCh = paCh + "{c: " + d2s(pa + 1, 0) + ", label: " + JsQuote(ChannelWords(pa + 1)) + ", xs: " + paXs + ", ys: " + paYs;
		paCh = paCh + ", mx: " + d2s(paMx, 4) + ", my: " + d2s(paMy, 4) + ", wx: " + ShiftText(TransX[pa]) + ", wy: " + ShiftText(TransY[pa]) + ", n: " + d2s(paN, 0) + "}";
	}
	paOut = "{title: " + JsQuote(ProgramName) + ", note: " + JsQuote(paNote) + ", warn: " + JsQuote(WARN_SAME);
	paOut = paOut + ", kind: 'apply', reference: " + JsQuote(ChannelWords(ReferenceChannel)) + ", images: " + d2s(RunImages, 0);
	paOut = paOut + ", channels: [" + paCh + "], buttons: ['Apply offsets', 'Cancel'], scripted: ''}";
	return paOut;
}

/* Apply offset from a saved offsets folder: the points of the run that
 * calculated the offsets, from its log, the sub-pixel shift of each image a
 * channel was aligned on, as that run's plot showed them. Into RunXs and RunYs
 * (JavaScript arrays), RunN, RunMx, RunMy and RunImages. RunLog is the log
 * read, "" for none: typed and last offsets have no run to show, and a folder
 * without its log shows the offsets alone
 */
function ReferenceRunPoints() {
	RunLog = "";
	RunImages = 0;
	if (TransSource != "folder") return;
	rpPath = TransFolder + DETAILS_FOLDER + "/" + LOG_FILE;
	if (!File.exists(rpPath)) rpPath = TransFolder + LOG_FILE;
	if (!File.exists(rpPath)) return;
	rpGot = OffsetsCall("'' + OffsetsWindows.logRows(" + JsQuote(rpPath) + ");");
	if (!startsWith(rpGot, "OK")) return;
	rpLines = split(rpGot, "\n");
	rpLast = "";
	for (rp = 1; rp < rpLines.length; rp++) {
		rpF = split(rpLines[rp], "\t");
		if (rpF.length < 5) continue;
		if (rpF[0] != rpLast) RunImages++;
		rpLast = rpF[0];
	}
	RunN = newArray(ChannelsDetected);
	RunMx = newArray(ChannelsDetected);
	RunMy = newArray(ChannelsDetected);
	RunXs = newArray(ChannelsDetected);
	RunYs = newArray(ChannelsDetected);
	for (rc = 0; rc < ChannelsDetected; rc++) {
		rcXs = newArray(rpLines.length);
		rcYs = newArray(rpLines.length);
		rcN = 0;
		for (rp = 1; rp < rpLines.length; rp++) {
			rpF = split(rpLines[rp], "\t");
			if (rpF.length < 5) continue;
			if (parseInt(rpF[1]) != rc + 1) continue;
			if (AppliedByMeasure(rpF[2]) == 0) continue;
			rpVx = parseFloat(rpF[3]);
			rpVy = parseFloat(rpF[4]);
			if (isNaN(rpVx)) continue;
			if (isNaN(rpVy)) continue;
			rcXs[rcN] = rpVx;
			rcYs[rcN] = rpVy;
			rcN++;
		}
		RunN[rc] = rcN;
		RunXs[rc] = "[]";
		RunYs[rc] = "[]";
		if (rcN == 0) continue;
		rcXs = Array.trim(rcXs, rcN);
		rcYs = Array.trim(rcYs, rcN);
		RunMx[rc] = MedianOf(rcXs);
		RunMy[rc] = MedianOf(rcYs);
		RunXs[rc] = PointsArray(rcXs);
		RunYs[rc] = PointsArray(rcYs);
	}
	RunLog = rpPath;
}

//Numbers as a JavaScript array, to three decimals, built in the string buffer
function PointsArray(jnV) {
	String.resetBuffer;
	String.append("[");
	for (jn = 0; jn < jnV.length; jn++) {
		if (jn > 0) String.append(",");
		String.append(d2s(jnV[jn], 3));
	}
	String.append("]");
	jnOut = String.buffer;
	return jnOut;
}

//1 when Calculate offset aligned any channel on any image, so it has offsets to save (SavedOffsets first)
function AnyAligned() {
	for (aa = 0; aa < ChannelsDetected; aa++) {
		if (SaveRole[aa] == "Aligned") return 1;
	}
	return 0;
}

//Apply offset's record lines on its plot: where it is, and the run its points come from
function ApplyPlotWords() {
	apOut = "";
	if (PlotSaved == "OK") apOut = "The offsets plot, as it was shown before anything was written: " + PLOT_FILE + "\n";
	if (PlotSaved != "OK") {
		if (PlotSaved != "") apOut = "The offsets plot could not be saved: " + PlotSaved + "\n";
	}
	if (RunLog != "") apOut = apOut + "  Its points are the images of the run that calculated the offsets, from " + RunLog + "\n";
	return apOut;
}

//An image written, by its place in the output, added to the list a later run that replaces this output deletes by
function NoteWritten(nwRel) {
	File.append(nwRel, DetailsDir + WRITTEN_FILE);
}

//The record's line on that list
function WrittenWords() {
	wwOut = "The images written, each by its place in the output: " + WRITTEN_FILE + ". A run that replaces this output deletes them by it\n";
	return wwOut;
}

/* THE OFFSETS PLOT, before anything is written: every shift the
 * path applies, or Apply offset's offsets. 1 to go on, 0 for Cancel, -1 for
 * the window closed. A harness answers with plot= (cancel, closed, else on),
 * and gets the plot as shown and its spec in its pictures folder
 */
function ShowOffsets() {
	SummarizeShifts();
	SavedOffsets();
	//What the series matched so far took, as the plot shows it, kept for the plot saved after writing
	PlotShareWarn = SeriesShareWarn();
	soSpec = PlotSpec();
	if (Scripted == 1) {
		if (ScPictures != "") {
			MakeFolders(ScPictures);
			soPic = OffsetsCall("'' + OffsetsWindows.savePlot(" + soSpec + ", " + JsQuote(ScPictures + "Offsets plot shown.png") + ");");
			File.saveString(soSpec, ScPictures + "Offsets plot spec.txt");
		}
		if (ScPlot == "cancel") return 0;
		if (ScPlot == "closed") return -1;
		return 1;
	}
	soReply = OffsetsCall("'' + OffsetsWindows.showPlot(" + soSpec + ");");
	if (startsWith(soReply, "ERROR|")) Refuse("The offsets plot could not be shown:\n \n" + substring(soReply, 6));
	if (soReply == "HEADLESS") Refuse(ProgramName + " needs a screen.");
	if (soReply == "CLOSED") return -1;
	soLines = split(soReply, "\n");
	soButton = GetStoredParameter(soLines, "button");
	if (soButton == "Apply offsets") return 1;
	if (soButton == "Save offsets") return 1;
	if (soButton == "Finish") return 1;
	return 0;
}

//The plot saved in the details folder, as it was shown. PlotSaved says how it went
function SavePlot() {
	PlotSaved = OffsetsCall("'' + OffsetsWindows.savePlot(" + PlotSpec() + ", " + JsQuote(DetailsDir + PLOT_FILE) + ");");
}

/* THE SUMMARY, the few lines a person reads first: per channel the shift
 * applied, with the plot's sign (+x moves the channel right, +y down), and in
 * Calculate offset the offsets saved
 */
function WriteSummary() {
	wsmOut = PLUGIN_NAME + " - " + ProgramName + "\n" + SourceWords + ", finished " + TimeShown(TimeStamp()) + "\n\n";
	//A series' channel shifts here are its frame 1's, and the drift has its own line
	wsmFrame = "";
	if (SeriesRun == 1) wsmFrame = " on frame 1";
	if (OffsetKind == "apply") {
		wsmOut = wsmOut + "Every image moved by one offset per channel, " + TransFrom + "\n";
	} else if (OffsetKind == "calculate") {
		if (OffsetsWritten == 1) wsmOut = wsmOut + "The offsets saved, per channel: the median shift of the images measured" + wsmFrame + ", to the sub-pixel and in whole pixels\n";
		if (OffsetsWritten != 1) wsmOut = wsmOut + "No offsets saved: no channel was aligned on any image measured\n";
	} else {
		wsmOut = wsmOut + "The shift applied to each channel" + wsmFrame + ": the median over the images, and how far they spread from it\n";
	}
	wsmOut = wsmOut + SamplingShort();
	wsmOut = wsmOut + "A shift moves the channel: +x right, +y down\n";
	if (TallySeries > 0) wsmOut = wsmOut + TallyDriftWords() + "\n";
	wsmOut = wsmOut + "\n";
	wsmBy = ", the drift and its match in each frame added";
	if (DriftKept == 1) wsmBy = ", its match in each frame";
	for (wsm = 0; wsm < ChannelsDetected; wsm++) {
		wsmC = wsm + 1;
		wsmLine = "" + ChannelWords(wsmC) + ": ";
		wsmRange = TallyRangeWords(wsm);
		if (OffsetKind == "apply") {
			wsmLine = wsmLine + "x " + ShiftText(TransX[wsm]) + ", y " + ShiftText(TransY[wsm]) + " px";
			if (wsmC == ReferenceChannel) wsmLine = wsmLine + ", the reference";
			if (wsmC != ReferenceChannel) wsmLine = wsmLine + LeftoverWords(wsm);
			if (wsmRange != "") wsmLine = wsmLine + ". Moved by " + wsmRange + ", the drift added";
		} else if (wsmC == ReferenceChannel) {
			if (wsmRange == "") wsmLine = wsmLine + "the reference, never moved";
			if (wsmRange != "") wsmLine = wsmLine + "the reference, moved by the drift, " + wsmRange;
		} else if (ChannelIsBrightfield(wsmC) == 1) {
			wsmLine = wsmLine + "brightfield, never aligned";
			if (wsmRange != "") wsmLine = wsmLine + ", moved by the drift, " + wsmRange;
		} else if (SumN[wsm] < 1) {
			wsmLine = wsmLine + "not aligned on any image";
			if (wsmRange != "") wsmLine = wsmLine + ", moved by the drift, " + wsmRange;
			//Drift correction alone
			if (DriftOnly == 1) {
				wsmLine = "" + ChannelWords(wsmC) + ": moved by the drift alone";
				if (wsmRange != "") wsmLine = wsmLine + ", " + wsmRange;
			}
		} else {
			wsmWhole = "x " + d2s(SumX[wsm], 0) + ", y " + d2s(SumY[wsm], 0) + " px in whole pixels";
			if (Sampling == "subpixel") wsmWhole = "each image moved by its own sub-pixel shift";
			if (SumN[wsm] == 1) {
				if (Sampling == "subpixel") wsmWhole = "moved by it to the sub-pixel";
				wsmLine = wsmLine + "x " + Fixed(SumSx[wsm], 2) + ", y " + Fixed(SumSy[wsm], 2) + " px on the one image, " + wsmWhole;
			} else {
				wsmLine = wsmLine + "median x " + Fixed(SumSx[wsm], 2) + ", y " + Fixed(SumSy[wsm], 2) + " px over " + d2s(SumN[wsm], 0) + " images, " + wsmWhole;
				wsmLine = wsmLine + ". 90% of the images within " + d2s(SumSpread[wsm], 2) + " px of it";
			}
			if (OffsetKind == "calculate") {
				if (OffsetsWritten == 1) wsmLine = wsmLine + ". Saved as x " + Fixed(SumSx[wsm], 3) + ", y " + Fixed(SumSy[wsm], 3) + " px, x " + d2s(SaveX[wsm], 0) + ", y " + d2s(SaveY[wsm], 0) + " px in whole pixels";
			}
			if (OffsetKind == "random") {
				if (Sampling == "whole") {
					wsmLeft = ". Leftover after the whole pixels, the median over the images, x ";
					if (SumN[wsm] == 1) wsmLeft = ". Leftover after the whole pixels, x ";
					wsmLine = wsmLine + wsmLeft + Fixed(SumLx[wsm], 2) + ", y " + Fixed(SumLy[wsm], 2) + " px";
				}
			}
			//A series: the channel's whole move over the frames, and the frames that took another frame's answer
			if (wsmRange != "") wsmLine = wsmLine + ". Moved by " + wsmRange + wsmBy;
			if (TallyChanFrames[wsm] > 0) wsmLine = wsmLine + ". " + d2s(TallyChanTaken[wsm], 0) + " of " + d2s(TallyChanFrames[wsm], 0) + " frames took another frame's answer";
		}
		wsmOut = wsmOut + "  " + wsmLine + "\n";
	}
	if (Sampling == "subpixel") {
		wsmOut = wsmOut + "\nEach image's shifts, to the sub-pixel, are in " + SHIFTS_FILE + "\n";
	} else {
		wsmOut = wsmOut + "\nEach image's whole-pixel shifts and leftover sub-pixel offsets are in " + SHIFTS_FILE + "\n";
	}
	if (PlotSaved == "OK") wsmOut = wsmOut + "The offsets plot is " + PLOT_FILE + "\n";
	if (OffsetKind == "calculate") {
		if (OffsetsWritten == 1) wsmOut = wsmOut + "The offsets are in " + OFFSETS_FILE + ", which Deterministic offset reads, in\n  " + OutDir + "\n";
	}
	wsmWarn = 1;
	if (OffsetKind == "random") wsmWarn = 0;
	if (OffsetKind == "calculate") {
		if (OffsetsWritten != 1) wsmWarn = 0;
	}
	if (wsmWarn == 1) wsmOut = wsmOut + "\n" + WARN_SAME + "\n";
	File.saveString(wsmOut, DetailsDir + SUMMARY_FILE);
}

/* THE OFFSETS FILE, Calculate offset's one product, the file Apply offset
 * reads: a row per channel, its role, the images its median is over, the
 * sub-pixel median and the whole-pixel offset. UTF-8, for the channel names
 */
function WriteOffsetsFile() {
	wofText = "Channel,Channel_Name,Role,Images,Subpixel_X_px,Subpixel_Y_px,Shift_X_px,Shift_Y_px\n";
	for (wof = 0; wof < ChannelsDetected; wof++) {
		wofSx = "";
		wofSy = "";
		if (SaveRole[wof] == "Aligned") {
			wofSx = Fixed(SumSx[wof], 3);
			wofSy = Fixed(SumSy[wof], 3);
		}
		wofText = wofText + d2s(wof + 1, 0) + "," + CsvField(ChannelNames[wof]) + "," + SaveRole[wof] + "," + d2s(SumN[wof], 0) + "," + wofSx + "," + wofSy + "," + d2s(SaveX[wof], 0) + "," + d2s(SaveY[wof], 0) + "\n";
	}
	wofOk = OffsetsCall("'' + OffsetsWindows.writeText(" + JsQuote(OutDir + OFFSETS_FILE) + ", " + JsQuote(wofText) + ");");
	if (wofOk != "OK") Refuse("The offsets could not be saved:\n" + OutDir + OFFSETS_FILE + "\n \n" + wofOk);
	OffsetsWritten = 1;
}

////////////////////////// the last calculated offsets ///////////////////////////

/* The plugin's own config, which holds the settings and the last calculated
 * offsets: in ImageJ's preferences folder, else the temporary folder. A
 * harness's is in its config folder, or it has none
 */
function ConfigFile() {
	if (Scripted == 1) {
		if (ScConfig == "") return "";
		cfOut = ScConfig + PLUGIN_NAME + ".txt";
		return cfOut;
	}
	cfDir = getDirectory("preferences");
	if (cfDir != "") {
		if (File.isDirectory(cfDir)) {
			cfOut = "" + SlashFolder(cfDir) + PLUGIN_NAME + ".txt";
			return cfOut;
		}
	}
	cfOut = TempConfigFile();
	return cfOut;
}

function TempConfigFile() {
	tcfDir = getDirectory("temp");
	if (tcfDir == "") return "";
	tcfOut = "" + SlashFolder(tcfDir) + PLUGIN_NAME + ".txt";
	return tcfOut;
}

/* Calculate offset's offsets kept as the last calculated, for Apply offset's
 * third way: the config's other lines kept, the LastOffsets lines replaced.
 * The temporary folder when the config cannot be written
 */
function SaveLastOffsets() {
	LastOffsetsSaved = "";
	slFirst = ConfigFile();
	slTries = newArray(slFirst, "");
	if (Scripted != 1) slTries[1] = TempConfigFile();
	slNames = "";
	slX = "";
	slY = "";
	slSx = "";
	slSy = "";
	for (sl = 0; sl < ChannelsDetected; sl++) {
		slName = ChannelNames[sl];
		if (slName == "") slName = "-";
		slName = replace(slName, "\t", " ");
		if (sl > 0) {
			slNames = slNames + "\t";
			slX = slX + ",";
			slY = slY + ",";
			slSx = slSx + ",";
			slSy = slSy + ",";
		}
		slNames = slNames + slName;
		slX = slX + d2s(SaveX[sl], 0);
		slY = slY + d2s(SaveY[sl], 0);
		if (SaveRole[sl] == "Aligned") {
			slSx = slSx + Fixed(SumSx[sl], 3);
			slSy = slSy + Fixed(SumSy[sl], 3);
		} else {
			slSx = slSx + "none";
			slSy = slSy + "none";
		}
	}
	slAdd = "# The last calculated offsets, for Deterministic offset. Deleting these lines forgets them\n";
	slAdd = slAdd + "LastOffsetsFrom=" + OutDir + "\nLastOffsetsWhen=" + TimeShown(TimeStamp()) + "\nLastOffsetsMs=" + d2s(getTime(), 0) + "\nLastOffsetsReference=" + d2s(ReferenceChannel, 0);
	slAdd = slAdd + "\nLastOffsetsNames=" + slNames + "\nLastOffsetsX=" + slX + "\nLastOffsetsY=" + slY;
	slAdd = slAdd + "\nLastOffsetsSubpixelX=" + slSx + "\nLastOffsetsSubpixelY=" + slSy + "\n";
	for (st = 0; st < 2; st++) {
		slPath = slTries[st];
		if (slPath == "") continue;
		slKeep = "# " + PLUGIN_NAME + " settings. Delete this file to return to the defaults.\n";
		if (File.exists(slPath)) {
			slKeep = "";
			slOld = split(File.openAsString(slPath), "\n");
			for (sl = 0; sl < slOld.length; sl++) {
				if (startsWith(slOld[sl], "LastOffsets")) continue;
				if (startsWith(slOld[sl], "# The last calculated")) continue;
				slKeep = slKeep + replace(slOld[sl], "\r", "") + "\n";
			}
		}
		slOk = OffsetsCall("'' + OffsetsWindows.writeText(" + JsQuote(slPath) + ", " + JsQuote(slKeep + slAdd) + ");");
		if (slOk == "OK") {
			LastOffsetsSaved = slPath;
			return;
		}
	}
}

/* The last calculated offsets, from the config or the temporary folder's,
 * whichever was saved later (the temporary folder takes them when the config
 * cannot be written): LoHas 1 with LoFrom, LoWhen, LoNames, LoRef, LoX and LoY,
 * or LoHas 0
 */
function ReadLastOffsets() {
	LoHas = 0;
	rlBest = -1;
	rlFirst = ConfigFile();
	rlTries = newArray(rlFirst, "");
	if (Scripted != 1) rlTries[1] = TempConfigFile();
	for (rl = 0; rl < 2; rl++) {
		rlPath = rlTries[rl];
		if (rlPath == "") continue;
		if (!File.exists(rlPath)) continue;
		rlLines = split(File.openAsString(rlPath), "\n");
		rlFrom = GetStoredParameter(rlLines, "LastOffsetsFrom");
		if (rlFrom == "") continue;
		rlX = split(GetStoredParameter(rlLines, "LastOffsetsX"), ",");
		rlY = split(GetStoredParameter(rlLines, "LastOffsetsY"), ",");
		rlRef = parseInt(GetStoredParameter(rlLines, "LastOffsetsReference"));
		if (isNaN(rlRef)) continue;
		if (rlX.length != rlY.length) continue;
		rlBad = 0;
		rlXs = newArray(rlX.length);
		rlYs = newArray(rlX.length);
		for (rx = 0; rx < rlX.length; rx++) {
			rlXs[rx] = parseInt(rlX[rx]);
			rlYs[rx] = parseInt(rlY[rx]);
			if (isNaN(rlXs[rx])) rlBad = 1;
			if (isNaN(rlYs[rx])) rlBad = 1;
		}
		if (rlBad == 1) continue;
		rlMs = parseFloat(GetStoredParameter(rlLines, "LastOffsetsMs"));
		if (isNaN(rlMs)) rlMs = 0;
		if (rlMs <= rlBest) continue;
		rlBest = rlMs;
		LoX = Array.copy(rlXs);
		LoY = Array.copy(rlYs);
		LoSubX = split(GetStoredParameter(rlLines, "LastOffsetsSubpixelX"), ",");
		LoSubY = split(GetStoredParameter(rlLines, "LastOffsetsSubpixelY"), ",");
		if (LoSubX.length != rlX.length || LoSubY.length != rlX.length) {
			LoSubX = newArray(rlX.length);
			LoSubY = newArray(rlX.length);
			for (rx = 0; rx < rlX.length; rx++) {
				LoSubX[rx] = "none";
				LoSubY[rx] = "none";
			}
		}
		LoNames = split(GetStoredParameter(rlLines, "LastOffsetsNames"), "\t");
		LoFrom = rlFrom;
		LoWhen = GetStoredParameter(rlLines, "LastOffsetsWhen");
		LoRef = rlRef;
		LoHas = 1;
	}
}

//The last calculated offsets for the source window, a JavaScript object, or null
function LastSpec() {
	if (LoHas != 1) return "null";
	lsNames = "";
	lsX = "";
	lsY = "";
	lsSx = "";
	lsSy = "";
	for (ls = 0; ls < LoX.length; ls++) {
		lsName = "";
		if (ls < LoNames.length) lsName = LoNames[ls];
		if (lsName == "-") lsName = "";
		if (ls > 0) {
			lsNames = lsNames + ", ";
			lsX = lsX + ",";
			lsY = lsY + ",";
			lsSx = lsSx + ", ";
			lsSy = lsSy + ", ";
		}
		lsNames = lsNames + JsQuote(lsName);
		lsX = lsX + d2s(LoX[ls], 0);
		lsY = lsY + d2s(LoY[ls], 0);
		lsSx = lsSx + JsQuote(LoSubX[ls]);
		lsSy = lsSy + JsQuote(LoSubY[ls]);
	}
	lsOut = "{from: " + JsQuote(LoFrom) + ", when: " + JsQuote(LoWhen) + ", names: [" + lsNames + "], reference: " + d2s(LoRef, 0) + ", x: [" + lsX + "], y: [" + lsY + "]";
	lsOut = lsOut + ", sx: [" + lsSx + "], sy: [" + lsSy + "]}";
	return lsOut;
}

/////////////////////////// Apply offset's offsets /////////////////////////

/* WHERE APPLY OFFSET'S OFFSETS COME FROM: typed in, a saved offsets folder, or
 * the last calculated, chosen in the source window and checked there against
 * the image (the plot of them, with the warning, comes next): its channel count,
 * the reference at 0, 0, whole pixels, a crop that leaves something. A harness
 * answers with source=, offsets=, offsetsreference= and offsetsfolder=,
 * through the same checks and the same words. Into TransRef, TransX, TransY,
 * TransFolder and TransFrom
 */
function AskOffsetsSource() {
	ReadLastOffsets();
	aoSub = "false";
	if (Sampling == "subpixel") aoSub = "true";
	aoArgs = d2s(ChannelsDetected, 0) + ", " + d2s(RepWidth, 0) + ", " + d2s(RepHeight, 0) + ", " + JsQuote(ImageWords) + ", " + aoSub;
	aoSrc = "";
	if (Scripted == 1) {
		aoSrc = ScSource;
		aoGot = "";
		if (aoSrc == "typed") {
			aoPairs = split(ScOffsets, ";");
			aoXs = "";
			aoYs = "";
			for (ao = 0; ao < aoPairs.length; ao++) {
				aoXY = split(aoPairs[ao], ",");
				if (aoXY.length != 2) Refuse("HARNESS: offsets= takes x,y per channel, joined by ;");
				if (ao > 0) {
					aoXs = aoXs + ", ";
					aoYs = aoYs + ", ";
				}
				aoXs = aoXs + JsQuote(String.trim(aoXY[0]));
				aoYs = aoYs + JsQuote(String.trim(aoXY[1]));
			}
			aoRef = parseInt(ScOffsetsReference);
			if (isNaN(aoRef)) aoRef = 1;
			aoGot = OffsetsCall("'' + OffsetsWindows.loadTyped(" + d2s(aoRef, 0) + ", [" + aoXs + "], [" + aoYs + "], " + aoArgs + ");");
			TransFolder = "";
		} else if (aoSrc == "folder") {
			aoGot = OffsetsCall("'' + OffsetsWindows.load(" + JsQuote(ScOffsetsFolder) + ", " + JsQuote(DETAILS_FOLDER) + ", " + JsQuote(OFFSETS_FILE) + ", " + aoArgs + ");");
			TransFolder = ScOffsetsFolder;
		} else if (aoSrc == "last") {
			aoGot = OffsetsCall("'' + OffsetsWindows.loadLast(" + LastSpec() + ", " + aoArgs + ");");
			TransFolder = LoFrom;
		} else {
			Refuse("HARNESS: source= takes typed, folder or last");
		}
		if (startsWith(aoGot, "ERROR|")) Refuse("The offsets could not be read:\n \n" + substring(aoGot, 6));
		if (startsWith(aoGot, "REFUSE|")) Refuse(substring(aoGot, 7) + "\n \nNothing was written.");
		aoParts = split(substring(aoGot, 3), "|");
		if (aoParts.length != 5) Refuse("The offsets came back in a form this program does not read:\n" + aoGot);
		aoRefText = aoParts[0];
		aoXText = aoParts[1];
		aoYText = aoParts[2];
		aoSxText = aoParts[3];
		aoSyText = aoParts[4];
	} else {
		aoNames = "";
		for (ao = 0; ao < ChannelsDetected; ao++) {
			if (ao > 0) aoNames = aoNames + ", ";
			aoNames = aoNames + JsQuote(ChannelWords(ao + 1));
		}
		//A z stack or a time series: what was read (stages 1, 2 and 5)
		aoNote = "";
		if (StackRun == 1 || SeriesRun == 1) aoNote = KindSentence();
		aoSpec = "{title: " + JsQuote(ProgramName) + ", note: " + JsQuote(aoNote) + ", names: [" + aoNames + "], n: " + d2s(ChannelsDetected, 0);
		aoSpec = aoSpec + ", w: " + d2s(RepWidth, 0) + ", h: " + d2s(RepHeight, 0) + ", what: " + JsQuote(ImageWords) + ", reference: 1";
		aoSpec = aoSpec + ", details: " + JsQuote(DETAILS_FOLDER) + ", file: " + JsQuote(OFFSETS_FILE) + ", last: " + LastSpec() + ", sub: " + aoSub + ", warn: '', scripted: ''}";
		aoReply = OffsetsCall("'' + OffsetsWindows.source(" + aoSpec + ");");
		if (startsWith(aoReply, "ERROR|")) Refuse("The offsets window could not be shown:\n \n" + substring(aoReply, 6));
		if (aoReply == "HEADLESS") Refuse(ProgramName + " needs a screen.");
		aoLines = split(aoReply, "\n");
		aoButton = GetStoredParameter(aoLines, "button");
		if (aoButton != "Continue") EndQuietly();
		aoSrc = GetStoredParameter(aoLines, "source");
		TransFolder = GetStoredParameter(aoLines, "folder");
		aoRefText = GetStoredParameter(aoLines, "reference");
		aoXText = GetStoredParameter(aoLines, "x");
		aoYText = GetStoredParameter(aoLines, "y");
		aoSxText = GetStoredParameter(aoLines, "sx");
		aoSyText = GetStoredParameter(aoLines, "sy");
	}
	TransSource = aoSrc;
	TransRef = parseInt(aoRefText);
	aoX = split(aoXText, ",");
	aoY = split(aoYText, ",");
	if (aoX.length != ChannelsDetected || aoY.length != ChannelsDetected) Refuse("The offsets came back for " + d2s(aoX.length, 0) + " channels, not " + d2s(ChannelsDetected, 0) + ". Nothing was written.");
	aoSx = split(aoSxText, ",");
	aoSy = split(aoSyText, ",");
	TransX = newArray(ChannelsDetected);
	TransY = newArray(ChannelsDetected);
	TransSubX = newArray(ChannelsDetected);
	TransSubY = newArray(ChannelsDetected);
	TransSubKnown = newArray(ChannelsDetected);
	for (ao = 0; ao < ChannelsDetected; ao++) {
		TransX[ao] = parseFloat(aoX[ao]);
		TransY[ao] = parseFloat(aoY[ao]);
		if (isNaN(TransX[ao]) || isNaN(TransY[ao])) Refuse("Channel " + d2s(ao + 1, 0) + "'s offset came back as no number. Nothing was written.");
		if (aoSx.length != ChannelsDetected) continue;
		if (aoSy.length != ChannelsDetected) continue;
		aoSxV = parseFloat(aoSx[ao]);
		aoSyV = parseFloat(aoSy[ao]);
		if (isNaN(aoSxV)) continue;
		if (isNaN(aoSyV)) continue;
		TransSubX[ao] = aoSxV;
		TransSubY[ao] = aoSyV;
		TransSubKnown[ao] = 1;
	}
	TransFrom = "typed in";
	if (aoSrc == "folder") TransFrom = "from the saved offsets in " + TransFolder;
	if (aoSrc == "last") TransFrom = "the last calculated, saved in " + LoFrom + " at " + LoWhen;
}

/* Apply offset's offsets, the same for every image: each channel's shift, the
 * reference, and the crop, the largest offset from both sides. Every image is
 * written unless pass B finds it cannot be (ApplyRefusal)
 */
function FillTranslation() {
	ReferenceChannel = TransRef;
	for (ft = 0; ft < ChannelsDetected; ft++) {
		CorrectedChannel[ft] = 1;
		if ((ft + 1) == ReferenceChannel) CorrectedChannel[ft] = 0;
	}
	for (fi = 0; fi < PathCount; fi++) {
		RecUsable[fi] = 1;
		RecAssessed[fi] = 1;
		for (ft = 0; ft < ChannelsDetected; ft++) {
			ftSlot = fi * ChannelsDetected + ft;
			RecDx[ftSlot] = TransX[ft];
			RecDy[ftSlot] = TransY[ft];
			RecMag[ftSlot] = sqrt(TransX[ft] * TransX[ft] + TransY[ft] * TransY[ft]);
			RecReason[ftSlot] = REASON_OFFSET;
			if (RecMag[ftSlot] == 0) RecReason[ftSlot] = REASON_NO_OFFSET;
			if ((ft + 1) == ReferenceChannel) RecReason[ftSlot] = "Reference";
		}
	}
	FillMoves();
}

//"" when an image can take the offsets, else why not: its kind, its channel count, a crop that leaves nothing
function ApplyRefusal(arW, arH, arC, arZ, arT) {
	arKind = KindRefusal(arZ, arT);
	if (arKind != "") return arKind;
	if (arC != ChannelsDetected) return d2s(arC, 0) + " channels where the offsets have " + d2s(ChannelsDetected, 0);
	arSmall = 0;
	if (arW <= 2 * CropX) arSmall = 1;
	if (arH <= 2 * CropY) arSmall = 1;
	if (arSmall == 1) return "Too small for the offsets: " + d2s(arW, 0) + " x " + d2s(arH, 0) + " px, cropped by " + d2s(CropX, 0) + " and " + d2s(CropY, 0) + " px from each side";
	//A time series' frames are matched to its frame 1 within the search range
	if (arT > 1) {
		arShort = minOf(arW, arH);
		if (arShort <= 2 * OffsetSearchRange) return "Too small for the " + d2s(OffsetSearchRange, 0) + " px search range its frames are matched in (short side " + d2s(arShort, 0) + " px)";
	}
	return "";
}

/* An aligned copy's name, from its source's obName in the folder obDir:
 * less its extension, and an OME-TIFF's ".ome" too, as the copy is a
 * plain ImageJ TIFF, unless another file in that folder would take the same
 * name, less its own extension and ".ome", when the ".ome" stays
 */
function OutputBase(obName, obDir) {
	obOut = obName;
	obDot = lastIndexOf(obOut, ".");
	if (obDot <= 0) return obOut;
	obExt = toLowerCase(substring(obOut, obDot));
	obOut = substring(obOut, 0, obDot);
	if (obExt != ".tif" && obExt != ".tiff") return obOut;
	if (!endsWith(toLowerCase(obOut), ".ome")) return obOut;
	obBare = substring(obOut, 0, lengthOf(obOut) - 4);
	if (obBare == "") return obOut;
	if (obDir != OmeDirSeen) {
		OmeDirSeen = obDir;
		OmeDirList = getFileList(obDir);
	}
	obBareLow = toLowerCase(obBare);
	for (ob = 0; ob < OmeDirList.length; ob++) {
		obF = OmeDirList[ob];
		if (obF == obName) continue;
		if (endsWith(obF, "/")) continue;
		obFDot = lastIndexOf(obF, ".");
		if (obFDot > 0) obF = substring(obF, 0, obFDot);
		obF = toLowerCase(obF);
		if (endsWith(obF, ".ome")) obF = substring(obF, 0, lengthOf(obF) - 4);
		if (obF == obBareLow) return obOut;
	}
	return obBare;
}

///////////////////////////// an earlier run's output /////////////////////////////

/* An earlier run's output where this run writes: replaced or the run
 * stops. A folder of the name this plugin did not write is never touched: the
 * run is refused. An interrupted run's leftovers, with no finished run's files
 * among them, are replaced without asking. Nothing is deleted until writing
 * begins (RemoveEarlier), so a run stopped before then leaves it as it was
 */
function EarlierOutput() {
	ReplacePending = 0;
	if (!File.isDirectory(OutDir)) return;
	if (!File.isDirectory(DetailsDir)) {
		eoList = getFileList(OutDir);
		if (eoList.length == 0) return;
		Refuse("This folder already exists and was not made by " + PLUGIN_NAME + ":\n" + OutDir
			+ "\n \nMove or rename it, then run again. Nothing was written.");
	}
	if (EarlierThere() == 0) {
		ReplacePending = 1;
		return;
	}
	eoAnswer = "";
	eoReplace = "Replace earlier output";
	if (Scripted == 1) {
		//Never silent: a harness that stopped here would read the earlier run's files as its own
		if (ScEarlier != "replace") Refuse("HARNESS: earlier output in " + OutDir + " and earlier=replace not given. Nothing was written.");
		eoAnswer = eoReplace;
	} else {
		eoSpec = "{title: " + JsQuote(ProgramName) + ", note: " + JsQuote("Earlier output was found in\n" + OutDir);
		eoSpec = eoSpec + ", choices: [{label: " + JsQuote(eoReplace) + ", note: " + JsQuote("Deleted when this run saves") + "}, {label: 'Stop', note: 'Keep the earlier output'}], fill: 1, scripted: ''}";
		eoReply = SheetCall("'' + OptionsSheet.choice(" + eoSpec + ");");
		eoLines = split(eoReply, "\n");
		eoAnswer = GetStoredParameter(eoLines, "button");
	}
	if (eoAnswer != eoReplace) EndQuietly();
	ReplacePending = 1;
}

//1 when a finished run's files are in the output folder
function EarlierThere() {
	etNames = newArray(RECORD_FILE, SUMMARY_FILE, SHIFTS_FILE, SKIPPED_FILE);
	for (et = 0; et < etNames.length; et++) {
		if (File.exists(DetailsDir + etNames[et])) return 1;
	}
	if (File.exists(OutDir + OFFSETS_FILE)) return 1;
	return 0;
}

/* The earlier run's output, once this run starts writing: the images it
 * wrote, by its list of them, and each folder that leaves empty, then the
 * files the details folder holds by name and the offsets file. A file the
 * earlier run did not write, an image the operator put in the folder
 * included, is never touched
 */
function RemoveEarlier() {
	if (ReplacePending != 1) return;
	RemoveWritten();
	reNames = newArray(RECORD_FILE, SUMMARY_FILE, SHIFTS_FILE, LOG_FILE, SKIPPED_FILE, PLOT_FILE, REPORT_FILE, OFFSETS_FILE, WRITTEN_FILE, SAMPLING_FILE,
		AGREEMENT_EXCLUDED_FILE, AGREEMENT_KEPT_FILE);
	for (re = 0; re < reNames.length; re++) DeleteIfExists(DetailsDir + reNames[re]);
	DeleteIfExists(OutDir + OFFSETS_FILE);
	ReplacePending = 0;
}

//The images on the earlier run's list, each from the output folder, and each folder above one that it leaves empty
function RemoveWritten() {
	rwPath = DetailsDir + WRITTEN_FILE;
	if (!File.exists(rwPath)) return;
	rwLines = split(File.openAsString(rwPath), "\n");
	for (rw = 0; rw < rwLines.length; rw++) {
		rwRel = replace(rwLines[rw], "\r", "");
		if (rwRel == "") continue;
		if (indexOf(rwRel, "..") >= 0) continue;
		if (startsWith(rwRel, "/")) continue;
		if (indexOf(rwRel, ":") >= 0) continue;
		DeleteIfExists(OutDir + rwRel);
		rwAt = lastIndexOf(rwRel, "/");
		while (rwAt > 0) {
			RemoveIfEmpty(OutDir + substring(rwRel, 0, rwAt + 1));
			rwAt = lastIndexOf(substring(rwRel, 0, rwAt), "/");
		}
	}
}

//A folder deleted when it holds nothing
function RemoveIfEmpty(rieDir) {
	if (!File.isDirectory(rieDir)) return;
	rieList = getFileList(rieDir);
	if (rieList.length == 0) rieOk = File.delete(rieDir);
}

////////////////////////////// small helpers ///////////////////////////////////

//Options sheet.js, its window for an earlier run's output, and a CSV field, as Align many images has them
function LoadOptionsSheet() {
	losPath = CaRoot + "Shared scripts/Options sheet.js";
	if (!File.exists(losPath)) Refuse(PLUGIN_NAME + "'s windows are missing:\n" + losPath + "\n \nInstall " + PLUGIN_NAME + " again.");
	OptionsSheetSource = File.openAsString(losPath);
	losAnswer = SheetCall("'' + typeof OptionsSheet;");
	if (losAnswer != "object") Refuse(PLUGIN_NAME + "'s windows did not load on this ImageJ:\n" + losPath + "\n \n"
		+ "Its script engine answered [" + losAnswer + "] where object was expected.");
}

function SheetCall(scCall) {
	scCode = OptionsSheetSource + "\n(function() { try { return " + scCall + " } catch (e) { return 'ERROR|' + e; } })();";
	scOut = eval("script", scCode);
	if (scOut == "") scOut = "ERROR|the window's script did not run";
	if (startsWith(scOut, "ERROR|")) Refuse("A " + PLUGIN_NAME + " window could not be shown:\n \n" + substring(scOut, 6));
	return scOut;
}

function CsvField(cfText) {
	cfOut = "" + cfText;
	cfNeeds = 0;
	if (indexOf(cfOut, ",") >= 0) cfNeeds = 1;
	if (indexOf(cfOut, "\"") >= 0) cfNeeds = 1;
	if (cfNeeds == 0) return cfOut;
	cfOut = replace(cfOut, "\"", "\"\"");
	cfOut = "\"" + cfOut + "\"";
	return cfOut;
}

//The log's rows, under the name Setup's copied WriteAssessmentRows calls: this image's own log
function AppendDocRow(fileName, row) {
	File.append(row, LogPath);
}

/* Every folder of a path that does not exist yet, from the top down. A
 * network path, //server/share/..., starts at its share: split drops the empty
 * fields of the leading //, which would otherwise rebuild it as /server/
 */
function MakeFolders(mfPath) {
	mfP = replace(mfPath, "\\\\", "/");
	if (File.isDirectory(mfP)) return;
	mfParts = split(mfP, "/");
	if (mfParts.length < 1) Refuse("A folder could not be made:\n" + mfP);
	mfAt = mfParts[0] + "/";
	if (startsWith(mfP, "/")) mfAt = "/" + mfParts[0] + "/";
	mfFrom = 1;
	if (startsWith(mfP, "//")) {
		if (mfParts.length < 2) Refuse("A folder could not be made:\n" + mfP);
		mfAt = "//" + mfParts[0] + "/" + mfParts[1] + "/";
		mfFrom = 2;
	}
	for (mf = mfFrom; mf < mfParts.length; mf++) {
		mfAt = mfAt + mfParts[mf] + "/";
		if (!File.isDirectory(mfAt)) File.makeDirectory(mfAt);
	}
	if (!File.isDirectory(mfP)) Refuse("A folder could not be made:\n" + mfP);
}
function CountWords(cwN, cwOne, cwMany) {
	cwOut = d2s(cwN, 0) + " " + cwMany;
	if (cwN == 1) cwOut = d2s(cwN, 0) + " " + cwOne;
	return cwOut;
}
function BuildWords() {
	bwPath = CaRoot + "Build.txt";
	if (!File.exists(bwPath)) return "";
	bwStamp = File.openAsString(bwPath);
	bwStamp = String.trim(bwStamp);
	bwOut = ", build " + bwStamp;
	return bwOut;
}

//A file's modified date and time as the records show times: 12-hour, to the
//second. File.lastModified gives the milliseconds as digits (rulebook)
function ModifiedWhen(mwPath) {
	mwMs = File.lastModified(mwPath);
	mwCode = "var f = new Packages.java.text.SimpleDateFormat('yyyy-MM-dd h:mm:ss a', Packages.java.util.Locale.US);\n"
		+ "'' + f.format(new Packages.java.util.Date(Packages.java.lang.Long.parseLong('" + mwMs + "')));";
	mwOut = eval("script", mwCode);
	if (mwOut == "") mwOut = File.dateLastModified(mwPath);
	return mwOut;
}
function CorrelationLoad() {
	clPath = CaRoot + "Shared scripts/Correlation.groovy";
	clStamp = "";
	if (File.exists(CaRoot + "Build.txt")) {
		clStamp = File.openAsString(CaRoot + "Build.txt");
		clStamp = String.trim(clStamp);
		clKey = "channel alignment jar " + clStamp;
	} else {
		if (!File.exists(clPath)) Refuse("The channel correlation is missing:\n" + clPath + "\n \n"
			+ "This folder is not a " + PLUGIN_NAME + " installation.");
		clKey = "channel alignment " + clPath + " " + d2s(File.length(clPath), 0) + " " + File.lastModified(clPath);
	}
	clHave = call("ij.IJ.getProperty", "fluoromap.correlate.key");
	if (clHave == clKey) return;
	clOld = call("java.lang.System.setProperty", "channel.alignment.load.path", clPath);
	clOld = call("java.lang.System.setProperty", "channel.alignment.load.stamp", clStamp);
	clOld = call("java.lang.System.setProperty", "channel.alignment.load.want", clKey);
	clCode = "var r;\n"
		+ "try {\n"
		+ "  var sp = Packages.java.lang.System;\n"
		+ "  var cl = Packages.ij.IJ.getClassLoader();\n"
		+ "  var build = null;\n"
		+ "  try { build = Packages.java.lang.Class.forName('ChannelAlignmentBuild', true, cl); } catch (e0) { throw 'NOJAR|' + e0; }\n"
		+ "  var stamp = String(sp.getProperty('channel.alignment.load.stamp'));\n"
		+ "  if (stamp !== '') {\n"
		+ "    var built = String(build.getField('STAMP').get(null));\n"
		+ "    if (built !== stamp) throw 'STALE|' + built;\n"
		+ "  } else {\n"
		+ "    var d = Packages.java.security.MessageDigest.getInstance('SHA-256').digest(\n"
		+ "      Packages.java.nio.file.Files.readAllBytes(new Packages.java.io.File(String(sp.getProperty('channel.alignment.load.path'))).toPath()));\n"
		+ "    var h = '';\n"
		+ "    for (var i = 0; i < d.length; i++) { var b = d[i] & 255; h = h + (b < 16 ? '0' : '') + b.toString(16); }\n"
		+ "    var have = '|' + String(build.getField('SOURCES').get(null)) + '|';\n"
		+ "    if (have.indexOf('|Correlation.groovy=' + h + '|') < 0) throw 'CHANGED|';\n"
		+ "  }\n"
		+ "  var obj = Packages.java.lang.Class.forName('ChannelAlignmentCorrelation', true, cl).newInstance();\n"
		+ "  Packages.ij.IJ.setProperty('fluoromap.correlate.obj', obj);\n"
		+ "  Packages.ij.IJ.setProperty('fluoromap.correlate.key', String(sp.getProperty('channel.alignment.load.want')));\n"
		+ "  r = 'OK';\n"
		+ "} catch (e) {\n"
		+ "  var s = String(e);\n"
		+ "  r = (s.indexOf('NOJAR|') === 0 || s.indexOf('STALE|') === 0 || s.indexOf('CHANGED|') === 0) ? s : 'ERROR|' + s;\n"
		+ "}\n"
		+ "r;";
	clOut = eval("script", clCode);
	if (startsWith(clOut, "NOJAR|")) Refuse(PLUGIN_NAME + "'s compiled correlation is not installed in this Fiji\n"
		+ "(plugins/" + PLUGIN_NAME + "/Channel-Alignment-helpers.jar).\n \nInstall " + PLUGIN_NAME + " again, then restart Fiji.");
	if (startsWith(clOut, "STALE|")) Refuse(PLUGIN_NAME + "'s compiled correlation is from another build.\n \n"
		+ "These programs: " + clStamp + "\nThe correlation: " + substring(clOut, 6) + "\n \nInstall " + PLUGIN_NAME + " again, then restart Fiji.");
	if (startsWith(clOut, "CHANGED|")) Refuse("The channel correlation in Fiji was not built from\n" + clPath + "\n \n"
		+ "Close Fiji, run ship.sh, and start Fiji again.");
	if (clOut != "OK") Refuse("The channel correlation could not be loaded on this ImageJ:\n" + clPath + "\n \n" + clOut);
}
function LoadAlignmentChoice() {
	lacPath = CaRoot + ALIGNMENT_CHOICE_REL;
	if (!File.exists(lacPath)) Refuse(PLUGIN_NAME + "'s choice window is missing:\n" + lacPath + "\n \n"
		+ "The installation is incomplete. Install " + PLUGIN_NAME + " again.");
	AlignmentChoiceSource = File.openAsString(lacPath);
	lacAnswer = AlignmentChoiceCall("'' + typeof AlignmentChoice;");
	if (lacAnswer != "object") Refuse(PLUGIN_NAME + "'s choice window did not load on this ImageJ:\n" + lacPath + "\n \n"
		+ "Its script engine answered [" + lacAnswer + "] where object was expected.");
}

function AlignmentChoiceCall(accCall) {
	accCode = AlignmentChoiceSource + "\n" + accCall;
	accOut = eval("script", accCode);
	return accOut;
}
function AcQuote(s) {
	aqBs = fromCharCode(92);
	aqOut = "";
	for (aq = 0; aq < lengthOf(s); aq++) {
		aqC = substring(s, aq, aq + 1);
		if (aqC == aqBs) aqC = aqBs + aqBs;
		else if (aqC == "\"") aqC = aqBs + "\"";
		else if (aqC == "\n") aqC = aqBs + "n";
		aqOut = aqOut + aqC;
	}
	return "\"" + aqOut + "\"";
}
function AcStrings(a) {
	asOut = "[";
	for (as = 0; as < a.length; as++) {
		if (as > 0) asOut = asOut + ", ";
		asOne = a[as];
		asQ = AcQuote(asOne);
		asOut = asOut + asQ;
	}
	return asOut + "]";
}
function AcNumbers(a) {
	anOut = "[";
	for (an = 0; an < a.length; an++) {
		if (an > 0) anOut = anOut + ", ";
		anOut = anOut + d2s(a[an], 0);
	}
	return anOut + "]";
}
function SampleReferencePairs() {
	RefSampled = 0;
	srSize = ChannelsDetected * ChannelsDetected * REF_SAMPLE_FIELDS;
	RefPairQ = newArray(srSize);
	RefOk = newArray(srSize);
	RefBm = newArray(srSize);
	RefGm = newArray(srSize);
	RefBx = newArray(srSize);
	RefBy = newArray(srSize);
	RefGx = newArray(srSize);
	RefGy = newArray(srSize);
	srCand = newArray(0);
	for (sr = 0; sr < ChannelsDetected; sr++) {
		srIs = CorrectableChannel(sr);
		if (srIs) srCand = Array.concat(srCand, sr);
	}
	if (srCand.length < 2) return;
	setBatchMode(true);
	srN = minOf(REF_SAMPLE_FIELDS, PathCount);
	/* A percentage, rewritten in place, and the Log closed once the sample is
	 * done: it says nothing anyone needs afterwards.
	 */
	srShown = 0;
	for (rf = 0; rf < srN; rf++) {
		srIdx = floor(rf * PathCount / srN);
		//Fields done so far, so the first line reads 0%
		srShown = ReportProgressStep(rf, srN, srShown, "Choosing the reference channel", "sampled");
		close("*");
		OpenIndex(srIdx);
		getDimensions(srW, srH, srC, srZ, srT);
		if (srZ * srT > 1) continue;
		srOk = ImageIsUsable(srIdx);
		if (!srOk) continue;
		srTile = computeTileSize(TILE_TARGET_UM, TILE_MIN_PX);
		if (srTile < 1) srTile = TILE_MIN_PX;
		DuplicateChannels();
		//Which candidates are present here with enough structure
		srPass = newArray(ChannelsDetected);
		for (sc = 0; sc < srCand.length; sc++) {
			srCh = srCand[sc];
			srT1 = "Channel" + d2s(srCh + 1, 0);
			if (!isOpen(srT1)) continue;
			srRes = StructureScore(srT1, srTile);
			if (srRes[0] >= STRUCTURE_MIN) srPass[srCh] = 1;
		}
		for (sa = 0; sa < srCand.length; sa++) {
			for (sb = sa + 1; sb < srCand.length; sb++) {
				srA = srCand[sa];
				srB = srCand[sb];
				srQ = 0;
				srS1 = (srA * ChannelsDetected + srB) * REF_SAMPLE_FIELDS + RefSampled;
				srS2 = (srB * ChannelsDetected + srA) * REF_SAMPLE_FIELDS + RefSampled;
				if (srPass[srA] == 1) {
					if (srPass[srB] == 1) {
						srTa = "Channel" + d2s(srA + 1, 0);
						srTb = "Channel" + d2s(srB + 1, 0);
						MeasureOffset(srTa, srTb);
						srQ = maxOf(offsetMargin, gapMargin);
						//Both slots alike: B against A is the same shift reversed,
						//and how far it moves does not depend on the sign
						for (srK = 0; srK < 2; srK++) {
							srSlot = srS1;
							if (srK == 1) srSlot = srS2;
							RefOk[srSlot] = 1;
							RefBm[srSlot] = offsetMargin;
							RefGm[srSlot] = gapMargin;
							RefBx[srSlot] = offsetX;
							RefBy[srSlot] = offsetY;
							RefGx[srSlot] = gapX;
							RefGy[srSlot] = gapY;
						}
					}
				}
				RefPairQ[srS1] = srQ;
				RefPairQ[srS2] = srQ;
			}
		}
		RefSampled++;
	}
	close("*");
	//100%, which closes the Log (ReportProgressStep)
	srShown = ReportProgressStep(srN, srN, srShown, "Choosing the reference channel", "sampled");
}
function PairQuality(a, b) {
	if (RefSampled < 1) return 0;
	pqV = newArray(RefSampled);
	for (pq = 0; pq < RefSampled; pq++) pqV[pq] = RefPairQ[(a * ChannelsDetected + b) * REF_SAMPLE_FIELDS + pq];
	return MedianOf(pqV);
}
function PairMovement(a, b) {
	pmBm = newArray(0);
	pmGm = newArray(0);
	pmBx = newArray(0);
	pmBy = newArray(0);
	pmGx = newArray(0);
	pmGy = newArray(0);
	for (pm = 0; pm < RefSampled; pm++) {
		pmSlot = (a * ChannelsDetected + b) * REF_SAMPLE_FIELDS + pm;
		if (RefOk[pmSlot] != 1) continue;
		pmBm = Array.concat(pmBm, RefBm[pmSlot]);
		pmGm = Array.concat(pmGm, RefGm[pmSlot]);
		pmBx = Array.concat(pmBx, RefBx[pmSlot]);
		pmBy = Array.concat(pmBy, RefBy[pmSlot]);
		pmGx = Array.concat(pmGx, RefGx[pmSlot]);
		pmGy = Array.concat(pmGy, RefGy[pmSlot]);
	}
	if (pmBx.length < 2) return 0;
	pmX = pmBx;
	pmY = pmBy;
	pmMb = MedianOf(pmBm);
	pmMg = MedianOf(pmGm);
	if (pmMg > pmMb) {
		pmX = pmGx;
		pmY = pmGy;
	}
	pmCx = MedianOf(pmX);
	pmCy = MedianOf(pmY);
	pmSum = 0;
	for (pm = 0; pm < pmX.length; pm++) {
		pmDx = pmX[pm] - pmCx;
		pmDy = pmY[pm] - pmCy;
		pmSum = pmSum + sqrt(pmDx * pmDx + pmDy * pmDy);
	}
	return pmSum / pmX.length;
}
function RaiseImageWindow() {
	riId = getImageID();
	riJS = "(function() { try {"
		+ " var imp = Packages.ij.WindowManager.getImage(" + d2s(riId, 0) + ");"
		+ " var w = null; if (imp != null) w = imp.getWindow();"
		+ " if (w != null) { w.setAlwaysOnTop(true); w.toFront(); w.setAlwaysOnTop(false); }"
		+ " } catch (e) {} })(); '';";
	riOut = eval("script", riJS);
}
function RaiseDialog(rdTitle) {
	rdJS = "(function() { var t = '" + rdTitle + "';"
		+ " var r = new java.lang.Runnable({ run: function() { try {"
		+ " for (var i = 0; i < 50; i++) {"
		+ " java.lang.Thread.sleep(100);"
		+ " var ws = java.awt.Window.getWindows();"
		+ " for (var j = 0; j < ws.length; j++) {"
		+ " var w = ws[j];"
		+ " if (w instanceof java.awt.Dialog) { if (w.isShowing()) { if (('' + w.getTitle()) == t) {"
		+ " w.setAlwaysOnTop(true); w.toFront(); w.setAlwaysOnTop(false); return;"
		+ " } } } } } } catch (e) {} } });"
		+ " var th = new java.lang.Thread(r); th.setDaemon(true); th.start(); })(); '';";
	rdOut = eval("script", rdJS);
}
function CorrectableChannel(i) {
	if (ChannelUsed[i] != 1) return false;
	ccBf = ChannelIsBrightfield(i + 1);
	if (ccBf == 1) return false;
	return true;
}
function AssessImage(idx) {
	/* Cleared first. A channel not reached below - absent from the file, not
	 * corrected, rejected before it was measured - must read as unmeasured, and
	 * these arrays are reused by every image in the experiment.
	 */
	for (aiC = 0; aiC < ChannelsDetected; aiC++) {
		aiSlot = idx * ChannelsDetected + aiC;
		RecScore[aiSlot] = 0;
		RecBx[aiSlot] = 0;
		RecBy[aiSlot] = 0;
		RecBq[aiSlot] = 0;
		RecBm[aiSlot] = 0;
		RecBsx[aiSlot] = 0;
		RecBsy[aiSlot] = 0;
		RecBe[aiSlot] = 0;
		RecGx[aiSlot] = 0;
		RecGy[aiSlot] = 0;
		RecGq[aiSlot] = 0;
		RecGm[aiSlot] = 0;
		RecGsx[aiSlot] = 0;
		RecGsy[aiSlot] = 0;
		RecGe[aiSlot] = 0;
		RecTileX[aiSlot] = 0;
		RecTileY[aiSlot] = 0;
		RecGate[aiSlot] = "Not corrected";
	}

	/* Per image, not once per run. The tile is specified in microns and
	 * converted against the image's own calibration, and a cached conversion
	 * would be wrong the moment an experiment mixes objectives. Read off
	 * "Original Image", before the duplicates, so it says which image the
	 * number came from.
	 */
	aiTile = computeTileSize(TILE_TARGET_UM, TILE_MIN_PX);
	if (aiTile < 1) {
		/* No calibration. The score is the tile's band variance over what the
		 * channel's own noise puts there (StructureScore), a ratio with no unit, so a
		 * tile in pixels still gives a usable score - the physical anchoring is
		 * lost, not the measurement.
		 */
		aiTile = TILE_MIN_PX;
	}
	RecTileSize[idx] = aiTile;

	DuplicateChannels();

	/* Structure scores, from the same windows the correlation will use, and
	 * where each channel's structure is densest - the tile the choice screen
	 * zooms to. Each channel against its own noise (StructureScore).
	 */
	aiScores = newArray(ChannelsDetected);
	aiTx = newArray(ChannelsDetected);
	aiTy = newArray(ChannelsDetected);
	for (aiS = 0; aiS < ChannelsDetected; aiS++) {
		//The reference is scored whether or not its box is ticked: with too
		//little structure, nothing in the image can be aligned to it
		if (CorrectedChannel[aiS] != 1) {
			if ((aiS + 1) != ReferenceChannel) continue;
		}
		//Absent from this image - the conversion stage drops unused channels
		if (channelPosition[aiS] < 1) continue;
		aiSrc = "Channel" + d2s(aiS + 1, 0);
		if (!isOpen(aiSrc)) continue;
		aiRes = StructureScore(aiSrc, aiTile);
		aiScores[aiS] = aiRes[0];
		aiTx[aiS] = aiRes[1];
		aiTy[aiS] = aiRes[2];
	}

	/* The reference channel must be in the image, or every offset below would be
	 * measured against a window that does not exist. It is chosen in this macro,
	 * so Setup's channel rule cannot cover it, and conversion may have dropped it.
	 */
	aiRefTitle = "Channel" + d2s(ReferenceChannel, 0);
	if (!isOpen(aiRefTitle)) {
		aiReason = "Reference channel Ch" + d2s(ReferenceChannel, 0) + " not in this image";
		SetGateForCorrected(idx, aiReason);
		return;
	}
	aiRefScore = aiScores[ReferenceChannel - 1];
	aiRefSlot = idx * ChannelsDetected + ReferenceChannel - 1;
	RecScore[aiRefSlot] = aiRefScore;
	if (aiRefScore < STRUCTURE_MIN) {
		SetGateForCorrected(idx, "Too little structure in the reference channel");
		return;
	}

	/* Both extremes are recorded for every channel that passes the structure
	 * check, whatever their strength: which one is used is not decided until the
	 * choice (FillChosen).
	 */
	for (aiT = 0; aiT < ChannelsDetected; aiT++) {
		if (CorrectedChannel[aiT] != 1) continue;
		if ((aiT + 1) == ReferenceChannel) continue;
		aiSlot = idx * ChannelsDetected + aiT;
		aiTarget = "Channel" + d2s(aiT + 1, 0);
		//Absent from this image - dropped by the conversion stage
		if (!isOpen(aiTarget)) {
			RecGate[aiSlot] = "Not in this image";
			continue;
		}
		RecScore[aiSlot] = aiScores[aiT];
		RecTileX[aiSlot] = aiTx[aiT];
		RecTileY[aiSlot] = aiTy[aiT];
		if (aiScores[aiT] < STRUCTURE_MIN) {
			RecGate[aiSlot] = "Too little structure";
			continue;
		}
		MeasureOffset(aiRefTitle, aiTarget);
		RecBx[aiSlot] = offsetX;
		RecBy[aiSlot] = offsetY;
		RecBq[aiSlot] = pnr;
		RecBm[aiSlot] = offsetMargin;
		RecBsx[aiSlot] = offsetSubX;
		RecBsy[aiSlot] = offsetSubY;
		if (offsetAtEdge) RecBe[aiSlot] = 1;
		RecGx[aiSlot] = gapX;
		RecGy[aiSlot] = gapY;
		RecGq[aiSlot] = gapDepth;
		RecGm[aiSlot] = gapMargin;
		RecGsx[aiSlot] = gapSubX;
		RecGsy[aiSlot] = gapSubY;
		if (gapAtEdge) RecGe[aiSlot] = 1;
		RecGate[aiSlot] = "";
	}
}
function SetGateForCorrected(idx, reason) {
	for (sr = 0; sr < ChannelsDetected; sr++) {
		if (CorrectedChannel[sr] != 1) continue;
		if ((sr + 1) == ReferenceChannel) continue;
		srSlot = idx * ChannelsDetected + sr;
		RecGate[srSlot] = reason;
	}
}
function ChoiceCandidate(idx, c) {
	if (RecUsable[idx] != 1) return false;
	//An image an earlier channel's review excluded is out: not shown again
	if (RecExcluded[idx] == 1) return false;
	ccSlot = idx * ChannelsDetected + c;
	if (RecGate[ccSlot] != "") return false;
	ccDx = RecBx[ccSlot] - RecGx[ccSlot];
	ccDy = RecBy[ccSlot] - RecGy[ccSlot];
	if (sqrt(ccDx * ccDx + ccDy * ccDy) <= 1.5) return false;
	return true;
}
function FillChosen(idx) {
	for (fc = 0; fc < ChannelsDetected; fc++) {
		fcSlot = idx * ChannelsDetected + fc;
		RecDx[fcSlot] = 0;
		RecDy[fcSlot] = 0;
		RecMag[fcSlot] = 0;
		RecPnr[fcSlot] = 0;
		RecSubX[fcSlot] = 0;
		RecSubY[fcSlot] = 0;
		RecReason[fcSlot] = "Not corrected";
		if (RecExcluded[idx] == 1) {
			RecReason[fcSlot] = REASON_EXCLUDED;
			continue;
		}
		if ((fc + 1) == ReferenceChannel) {
			RecReason[fcSlot] = "Reference";
			continue;
		}
		if (CorrectedChannel[fc] != 1) continue;
		fcGate = RecGate[fcSlot];
		if (fcGate != "") {
			RecReason[fcSlot] = fcGate;
			continue;
		}
		fcMode = ChannelMode[fc];
		if (fcMode == "none") {
			RecReason[fcSlot] = "No alignment chosen";
			continue;
		}
		if (fcMode == "gaps") {
			fcX = RecGx[fcSlot];
			fcY = RecGy[fcSlot];
			fcQ = RecGq[fcSlot];
			fcSx = RecGsx[fcSlot];
			fcSy = RecGsy[fcSlot];
			fcE = RecGe[fcSlot];
		} else {
			fcX = RecBx[fcSlot];
			fcY = RecBy[fcSlot];
			fcQ = RecBq[fcSlot];
			fcSx = RecBsx[fcSlot];
			fcSy = RecBsy[fcSlot];
			fcE = RecBe[fcSlot];
		}
		RecPnr[fcSlot] = fcQ;
		RecSubX[fcSlot] = fcSx;
		RecSubY[fcSlot] = fcSy;
		if (fcE == 1) {
			RecReason[fcSlot] = REASON_EDGE_KEPT;
			continue;
		}
		if (RecReview[fcSlot] == "unshifted") {
			RecReason[fcSlot] = REASON_UNSHIFTED;
			continue;
		}
		RecDx[fcSlot] = fcX;
		RecDy[fcSlot] = fcY;
		RecMag[fcSlot] = sqrt(fcX * fcX + fcY * fcY);
		RecReason[fcSlot] = "Recommended";
		//No offset detected: no whole pixel, and with Align to decimal no move at the thousandth FillMoves moves by either
		fcNone = 0;
		if (fcX == 0) {
			if (fcY == 0) fcNone = 1;
		}
		if (Sampling == "subpixel") {
			if (round(fcSx * 1000) / 1000 != 0) fcNone = 0;
			if (round(fcSy * 1000) / 1000 != 0) fcNone = 0;
		}
		if (fcNone == 1) RecReason[fcSlot] = "No offset detected";
		if (RecReview[fcSlot] == "kept") RecReason[fcSlot] = REASON_KEPT;
	}
}
function ComputeCrop() {
	CropX = 0;
	CropY = 0;
	for (cc = 0; cc < PathCount; cc++) {
		ccX = ImageShiftX(cc);
		ccY = ImageShiftY(cc);
		if (ccX > CropX) CropX = ccX;
		if (ccY > CropY) CropY = ccY;
	}
}
function ImageShiftX(idx) {
	isxMax = 0;
	for (isx = 0; isx < ChannelsDetected; isx++) {
		isxSlot = idx * ChannelsDetected + isx;
		isxV = abs(RecDx[isxSlot]);
		if (isxV > isxMax) isxMax = isxV;
	}
	return isxMax;
}
function ImageShiftY(idx) {
	isyMax = 0;
	for (isy = 0; isy < ChannelsDetected; isy++) {
		isySlot = idx * ChannelsDetected + isy;
		isyV = abs(RecDy[isySlot]);
		if (isyV > isyMax) isyMax = isyV;
	}
	return isyMax;
}
function WriteAssessmentRows(idx) {
	//The structure check is the same for every channel and image now
	warThreshold = STRUCTURE_MIN;

	for (war = 0; war < ChannelsDetected; war++) {
		if (CorrectedChannel[war] != 1) continue;
		if ((war + 1) == ReferenceChannel) continue;
		warSlot = idx * ChannelsDetected + war;
		//Assigned first: CsvSafe returns a string, which may not lead a
		//concatenation
		warName = CsvSafe(PathName[idx]);
		warMode = ChannelMode[war];
		warRow = warName + "," + d2s(war + 1, 0) + "," + d2s(RecDx[warSlot], 0) + ","
			+ d2s(RecDy[warSlot], 0) + "," + d2s(RecMag[warSlot], 2) + ","
			+ d2s(RecPnr[warSlot], 2) + "," + d2s(RecScore[warSlot], 6) + ","
			+ d2s(warThreshold, 6) + "," + RecReason[warSlot];
		warRow = warRow + "," + d2s(RecSubX[warSlot], 3) + "," + d2s(RecSubY[warSlot], 3);
		warRow = warRow + "," + warMode;
		warRow = warRow + "," + d2s(RecBx[warSlot], 0) + "," + d2s(RecBy[warSlot], 0) + "," + d2s(RecBq[warSlot], 2) + "," + d2s(RecBm[warSlot], 3) + "," + d2s(RecBsx[warSlot], 3) + "," + d2s(RecBsy[warSlot], 3);
		warRow = warRow + "," + d2s(RecGx[warSlot], 0) + "," + d2s(RecGy[warSlot], 0) + "," + d2s(RecGq[warSlot], 2) + "," + d2s(RecGm[warSlot], 3) + "," + d2s(RecGsx[warSlot], 3) + "," + d2s(RecGsy[warSlot], 3);
		warRow = warRow + "," + d2s(RecTileX[warSlot], 0) + "," + d2s(RecTileY[warSlot], 0);
		AppendDocRow("Channel alignment log.csv", warRow);
	}
}
function DuplicateChannels() {
	for (dc = 0; dc < ChannelsDetected; dc++) {
		//Only channels this image actually holds. Unused ones were dropped by
		//the conversion stage.
		if (channelPosition[dc] < 1) continue;
		selectImage("Original Image");
		run("Select None");
		run("Duplicate...", "title=Channel" + d2s(dc + 1, 0) + " duplicate channels=" + ActualChannel(dc + 1));
	}
	close("Original Image");
}
function AllocateRecommendations() {
	arN = PathCount * ChannelsDetected;
	//Applied, from the choice - see FillChosen
	RecDx     = newArray(arN);
	RecDy     = newArray(arN);
	RecMag    = newArray(arN);
	RecPnr    = newArray(arN);
	RecReason = newArray(arN);
	RecSubX   = newArray(arN);
	RecSubY   = newArray(arN);
	//Measured, by pass A - see AssessImage
	RecScore  = newArray(arN);
	RecBx  = newArray(arN);
	RecBy  = newArray(arN);
	RecBq  = newArray(arN);
	RecBm  = newArray(arN);
	RecBsx = newArray(arN);
	RecBsy = newArray(arN);
	RecBe  = newArray(arN);
	RecGx  = newArray(arN);
	RecGy  = newArray(arN);
	RecGq  = newArray(arN);
	RecGm  = newArray(arN);
	RecGsx = newArray(arN);
	RecGsy = newArray(arN);
	RecGe  = newArray(arN);
	RecGate = newArray(arN);
	RecTileX = newArray(arN);
	RecTileY = newArray(arN);
	RecTileSize = newArray(PathCount);
	//The outlier review - see AskReview
	RecExcluded = newArray(PathCount);
	RecReview = newArray(arN);
	ReviewDone = newArray(ChannelsDetected);
	ChannelOutlier = newArray(ChannelsDetected);
	for (ar2 = 0; ar2 < ChannelsDetected; ar2++) ChannelOutlier[ar2] = -1;
	RecUsable = newArray(PathCount);
	RecAssessed = newArray(PathCount);
	ChannelMode = newArray(ChannelsDetected);
	//newArray fills with the number 0, and an emptiness test against a string
	//would never match one
	for (ar2 = 0; ar2 < arN; ar2++) {
		RecReason[ar2] = "Not corrected";
		RecGate[ar2] = "Not corrected";
	}
	for (ar2 = 0; ar2 < ChannelsDetected; ar2++) ChannelMode[ar2] = "";
	for (ar2 = 0; ar2 < arN; ar2++) RecReview[ar2] = "";
}
function MedianOf(a) {
	moC = Array.copy(a);
	Array.sort(moC);
	moN = moC.length;
	if (moN == 0) return 0;
	if (moN % 2 == 1) return moC[(moN - 1) / 2];
	return (moC[moN / 2 - 1] + moC[moN / 2]) / 2;
}

// ---- the measured block: FluoroMAP Setup's text, verbatim (verify.sh) ----
function MeasureOffset(refTitle, targetTitle) {
	offsetX = 0;
	offsetY = 0;
	offsetMag = 0;
	pnr = 0;
	offsetSubX = 0;
	offsetSubY = 0;
	offsetAtEdge = false;
	gapX = 0;
	gapY = 0;
	gapDepth = 0;
	gapSubX = 0;
	gapSubY = 0;
	gapAtEdge = false;
	offsetMargin = 0;
	gapMargin = 0;

	// Duplicate both channels for correlation work. The median removes the
	// camera's hot pixels, which both channels share - see the fixed-in-code
	// notes at the head of the file.
	selectImage(refTitle);
	run("Select None");
	run("Duplicate...", "title=_PC_Ref");
	run("Median...", "radius=1");
	run("32-bit");

	selectImage(targetTitle);
	run("Select None");
	run("Duplicate...", "title=_PC_Mov");
	run("Median...", "radius=1");
	run("32-bit");

	// Mean-subtract
	selectWindow("_PC_Ref");
	getRawStatistics(nPx, mean1, min1, max1, std1);
	run("Subtract...", "value=" + mean1);

	selectWindow("_PC_Mov");
	getRawStatistics(nPx, mean2, min2, max2, std2);
	run("Subtract...", "value=" + mean2);

	// High-pass filter (remove low-frequency gradients), then variance-normalize
	HighPass("_PC_Ref");
	HighPass("_PC_Mov");
	NormalizeVariance("_PC_Ref");
	NormalizeVariance("_PC_Mov");

	/* Cross-correlate the whole field in the frequency domain, zero-padded
	 * (FullFieldCorrelate).
	 */
	FullFieldCorrelate("_PC_Ref", "_PC_Mov");

	/* Select the result before measuring it. The original measured whatever
	 * window FD Math happened to leave in front, so corrMean and corrStd - the
	 * entire pnr denominator - could come from one of the input images.
	 * FullFieldCorrelate leaves the surface selected; this does not rely on it.
	 */
	selectWindow("_PC_CorrSurface");
	run("Select None");
	getDimensions(corrW, corrH, cc, cs, cf);
	getRawStatistics(nPx, corrMean, corrMin, corrMax, corrStd);

	/* Restricted peak search within +/- the search range of centre. peakX
	 * lands in [centre - N, centre + N] inclusive, so offsetX lands in [-N, +N].
	 * The crop is not N: it is the largest shift applied (ComputeCrop).
	 */
	centerX = floor(corrW / 2);
	centerY = floor(corrH / 2);
	maxVal = -1e30;
	peakX = centerX;
	peakY = centerY;
	//The minimum in the same pass: "fills the gaps" - see the choice section
	minVal = 1e30;
	pitX = centerX;
	pitY = centerY;
	for (sy = centerY - OffsetSearchRange; sy <= centerY + OffsetSearchRange; sy++) {
		for (sx = centerX - OffsetSearchRange; sx <= centerX + OffsetSearchRange; sx++) {
			if (sx >= 0 && sx < corrW && sy >= 0 && sy < corrH) {
				v = getPixel(sx, sy);
				if (v > maxVal) {
					maxVal = v;
					peakX = sx;
					peakY = sy;
				}
				if (v < minVal) {
					minVal = v;
					pitX = sx;
					pitY = sy;
				}
			}
		}
	}

	/* The candidate margin, for both extremes: the winner's strength over the
	 * strength of the next candidate shift, the best other strict local extremum
	 * of its kind - higher (lower) than all eight neighbours - more than 2 px
	 * from it, within the search range. A ratio of two values on one surface, so
	 * it does not move with brightness or texture as the strength itself does;
	 * see ShiftCandidateMargin. The runner-up
	 * sat 10 px or more away on nearly every measured field, so the 2 px is not
	 * tuned (4 gave the same answer on every one). The neighbours are tested only
	 * for a pixel that would beat the runner-up so far, which keeps the pass to
	 * one read a pixel.
	 */
	runMax = -1e30;
	runMin = 1e30;
	for (sy = centerY - OffsetSearchRange; sy <= centerY + OffsetSearchRange; sy++) {
		if (sy < 1 || sy > corrH - 2) continue;
		for (sx = centerX - OffsetSearchRange; sx <= centerX + OffsetSearchRange; sx++) {
			if (sx < 1 || sx > corrW - 2) continue;
			v = getPixel(sx, sy);
			if (v > runMax) {
				unD = (sx - peakX) * (sx - peakX) + (sy - peakY) * (sy - peakY);
				if (unD > 4) {
					unIs = StrictExtremum(sx, sy, v, 1);
					if (unIs) runMax = v;
				}
			}
			if (v < runMin) {
				unD = (sx - pitX) * (sx - pitX) + (sy - pitY) * (sy - pitY);
				if (unD > 4) {
					unIs = StrictExtremum(sx, sy, v, -1);
					if (unIs) runMin = v;
				}
			}
		}
	}
	offsetMargin = CandidateMarginOf(maxVal - corrMean, runMax - corrMean);
	gapMargin = CandidateMarginOf(corrMean - minVal, corrMean - runMin);

	// Offset = peak displacement from centre
	offsetX = peakX - centerX;
	offsetY = peakY - centerY;
	offsetMag = sqrt(offsetX * offsetX + offsetY * offsetY);

	/* pnr: peak height relative to full-surface noise. The surface is the padded
	 * field's, larger than a square would be, and pnr and
	 * gapDepth come out about 2.3 times what the square gives (part B's beads,
	 * 2374 x 1966 against the 1024 square). They gate nothing: they are logged,
	 * and Recommendation compares the two with each other, never with a fixed
	 * number. The margins, the decision quantity, are ratios on one surface.
	 */
	if (corrStd > 0) pnr = (maxVal - corrMean) / corrStd;

	//On the edge of the square window: |dx| or |dy| at N. See AssessImage.
	if (abs(offsetX) >= OffsetSearchRange) offsetAtEdge = true;
	if (abs(offsetY) >= OffsetSearchRange) offsetAtEdge = true;

	/* The sub-pixel peak: a three-point parabola through the peak and its two
	 * neighbours on each axis. Recorded, never applied. The vertex of a parabola
	 * through a local maximum lies within half a pixel of it, so rounding this
	 * gives back offsetX and offsetY - the whole-pixel shift applied is the
	 * rounded sub-pixel estimate. On the TetraSpeck set it matched bead centroids
	 * to 0.15 px on average. The surface is still the selected window here.
	 */
	offsetSubX = offsetX;
	offsetSubY = offsetY;
	if (peakX >= 1 && peakX < corrW - 1) {
		spC = getPixel(peakX, peakY);
		spL = getPixel(peakX - 1, peakY);
		spR = getPixel(peakX + 1, peakY);
		spDen = spL - 2 * spC + spR;
		if (spDen != 0) offsetSubX = offsetX + 0.5 * (spL - spR) / spDen;
	}
	if (peakY >= 1 && peakY < corrH - 1) {
		spC = getPixel(peakX, peakY);
		spU = getPixel(peakX, peakY - 1);
		spD = getPixel(peakX, peakY + 1);
		spDen = spU - 2 * spC + spD;
		if (spDen != 0) offsetSubY = offsetY + 0.5 * (spU - spD) / spDen;
	}

	/* The same for the minimum: its shift, its depth below the surface mean in
	 * noise widths (the counterpart of pnr), the edge test and the parabola,
	 * whose vertex formula is the same for a minimum.
	 */
	gapX = pitX - centerX;
	gapY = pitY - centerY;
	gapDepth = 0;
	if (corrStd > 0) gapDepth = (corrMean - minVal) / corrStd;
	gapAtEdge = false;
	if (abs(gapX) >= OffsetSearchRange) gapAtEdge = true;
	if (abs(gapY) >= OffsetSearchRange) gapAtEdge = true;
	gapSubX = gapX;
	gapSubY = gapY;
	if (pitX >= 1 && pitX < corrW - 1) {
		spC = getPixel(pitX, pitY);
		spL = getPixel(pitX - 1, pitY);
		spR = getPixel(pitX + 1, pitY);
		spDen = spL - 2 * spC + spR;
		if (spDen != 0) gapSubX = gapX + 0.5 * (spL - spR) / spDen;
	}
	if (pitY >= 1 && pitY < corrH - 1) {
		spC = getPixel(pitX, pitY);
		spU = getPixel(pitX, pitY - 1);
		spD = getPixel(pitX, pitY + 1);
		spDen = spU - 2 * spC + spD;
		if (spDen != 0) gapSubY = gapY + 0.5 * (spU - spD) / spDen;
	}

	close("_PC_Ref");
	close("_PC_Mov");
	close("_PC_CorrSurface");
}
function StrictExtremum(x, y, v, sign) {
	for (seY = y - 1; seY <= y + 1; seY++) {
		for (seX = x - 1; seX <= x + 1; seX++) {
			if (seX == x) {
				if (seY == y) continue;
			}
			seN = getPixel(seX, seY);
			if (sign * v <= sign * seN) return false;
		}
	}
	return true;
}
function CandidateMarginOf(winner, runnerUp) {
	if (winner <= 0) return 0;
	if (runnerUp <= 0) return MARGIN_CAP;
	uoU = winner / runnerUp;
	if (uoU > MARGIN_CAP) return MARGIN_CAP;
	return uoU;
}
function HighPass(title) {
	selectWindow(title);
	run("Select None");
	run("Duplicate...", "title=_PC_LP");
	run("Gaussian Blur...", "sigma=" + BackgroundFlattening);
	imageCalculator("Subtract", title, "_PC_LP");
	close("_PC_LP");
}
function NormalizeVariance(title) {
	selectWindow(title);
	run("Select None");
	getRawStatistics(nPx, hpMean, hpMin, hpMax, hpStd);
	if (hpStd > 0) run("Divide...", "value=" + hpStd);
}
function FullFieldCorrelate(ffRef, ffMov) {
	CorrelationLoad();
	ffArgs = ffRef + "|" + ffMov + "|_PC_CorrSurface|" + d2s(OffsetSearchRange, 0) + "|pad";
	//Assigned: a bare call() prints what it returns to the Log
	ffOld = call("java.lang.System.setProperty", "fluoromap.correlate.args", ffArgs);
	ffOut = call("ij.IJ.getProperty", "fluoromap.correlate.obj");
	if (!startsWith(ffOut, "OK|")) exit("Channel offset correction could not correlate two channels:\n" + ffOut);
	selectWindow("_PC_CorrSurface");
}
function StructureScore(title, tileSize) {
	selectImage(title);
	run("Select None");
	run("Duplicate...", "title=_ss1");
	run("32-bit");
	/* The noise from the central square, NOISE_CROP_PX a side at most: the
	 * estimate was most of the check's time on a full camera field. Measured
	 * on 18 fields: the score within 20% of the full-field one on
	 * most channels, down to a third of it on three bright Hyper7 channels
	 * whose cells crowd the centre (still 490 and above); no-dye flats
	 * unchanged (2.08 at most); the weakest real channel 24.1 against 27.5.
	 * Half the time on a camera field; a field of NOISE_CROP_PX or less is
	 * measured whole, as before.
	 * Noise from the best tile instead was faster still but read the
	 * structure as noise: Hyper7 channel 2 fell to 6.2.
	 */
	getDimensions(ssW, ssH, ssC, ssZ, ssF);
	ssS = minOf(NOISE_CROP_PX, minOf(ssW, ssH));
	makeRectangle(round((ssW - ssS) / 2), round((ssH - ssS) / 2), ssS, ssS);
	run("Duplicate...", "title=_ssn");
	ssNoise = ChannelNoise("_ssn");
	close("_ssn");
	selectImage("_ss1");
	run("Select None");
	//A centre clipped almost throughout, as a background-subtracted field with
	//its cells at the sides: the whole field before giving up
	if (ssNoise < 0) {
		if (ssS < maxOf(ssW, ssH)) ssNoise = ChannelNoise("_ss1");
		selectImage("_ss1");
	}
	run("Duplicate...", "title=_ss2");
	run("Gaussian Blur...", "sigma=" + STRUCTURE_SIGMA_LARGE);
	selectImage("_ss1");
	run("Gaussian Blur...", "sigma=" + STRUCTURE_SIGMA_SMALL);
	imageCalculator("Subtract", "_ss1", "_ss2");
	close("_ss2");
	selectImage("_ss1");
	getDimensions(ssW, ssH, ssC, ssZ, ssF);
	//Out of the margin where the blurs see the image's edge
	ssM = round(3 * STRUCTURE_SIGMA_LARGE);
	ssTile = tileSize;
	if (ssTile > ssW - 2 * ssM) ssTile = ssW - 2 * ssM;
	if (ssTile > ssH - 2 * ssM) ssTile = ssH - 2 * ssM;
	ssBest = 0;
	ssBx = 0;
	ssBy = 0;
	if (ssTile > 0) {
		for (ty = ssM; ty + ssTile <= ssH - ssM; ty = ty + ssTile) {
			for (tx = ssM; tx + ssTile <= ssW - ssM; tx = tx + ssTile) {
				makeRectangle(tx, ty, ssTile, ssTile);
				getRawStatistics(ssN, ssMean, ssMin, ssMax, ssSd);
				if (ssSd * ssSd > ssBest) {
					ssBest = ssSd * ssSd;
					ssBx = tx;
					ssBy = ty;
				}
			}
		}
	}
	close("_ss1");
	//No noise to measure against - too few unclipped pixels - fails the check
	ssScore = 0;
	if (ssNoise > 0) {
		ssExpect = BAND_NOISE_GAIN * ssNoise * ssNoise;
		ssScore = ssBest / ssExpect - 1;
	}
	return newArray(ssScore, ssBx, ssBy);
}
function ChannelNoise(t) {
	cnX = DifferenceNoise(t, "x=1 y=0");
	cnY = DifferenceNoise(t, "x=0 y=1");
	if (cnX < 0 || cnY < 0) return -1;
	return maxOf(cnX, cnY);
}
function DifferenceNoise(t, dir) {
	selectImage(t);
	run("Select None");
	getRawStatistics(dnAll, dnAvg, dnLow, dnHigh);
	run("Duplicate...", "title=_dn1");
	run("32-bit");
	//NaN at the extremes: a 32-bit threshold with NaN Background
	dnEps = (dnHigh - dnLow) * 1e-6;
	if (dnEps <= 0) {
		close("_dn1");
		return -1;
	}
	setThreshold(dnLow + dnEps, dnHigh - dnEps);
	run("NaN Background");
	resetThreshold();
	run("Duplicate...", "title=_dn2");
	run("Translate...", dir + " interpolation=None");
	imageCalculator("Subtract", "_dn1", "_dn2");
	close("_dn2");
	selectImage("_dn1");
	getDimensions(dnW, dnH, dnC, dnZ, dnT);
	//The row and column Translate emptied are left out
	makeRectangle(2, 2, dnW - 4, dnH - 4);
	getRawStatistics(dnN, dnMean, dnMin, dnMax, dnSd);
	if (dnN < NOISE_MIN_PAIRS) {
		close("_dn1");
		return -1;
	}
	for (dnK = 0; dnK < 3; dnK++) {
		if (dnSd <= 0) break;
		dnLo = dnMean - 3 * dnSd;
		dnHi = dnMean + 3 * dnSd;
		getHistogram(dnV, dnCt, 1024, dnLo, dnHi);
		dnS0 = 0;
		dnS1 = 0;
		dnS2 = 0;
		for (dnB = 0; dnB < 1024; dnB++) {
			if (dnCt[dnB] == 0) continue;
			//The bin's centre: its lower edge is dnV[dnB]
			dnX = dnV[dnB] + 0.5 * (dnHi - dnLo) / 1024;
			dnS0 = dnS0 + dnCt[dnB];
			dnS1 = dnS1 + dnCt[dnB] * dnX;
			dnS2 = dnS2 + dnCt[dnB] * dnX * dnX;
		}
		if (dnS0 < 2) break;
		dnMean = dnS1 / dnS0;
		dnVar = dnS2 / dnS0 - dnMean * dnMean;
		if (dnVar < 0) dnVar = 0;
		dnSd = sqrt(dnVar);
	}
	close("_dn1");
	return dnSd / sqrt(2);
}
function computeTileSize(targetUm, minPx) {
	getPixelSize(ctUnit, ctPxW, ctPxH);

	// Bio-Formats standardizes to microns
	//The micron sign is written as its escape, not as the character. This file is
	//read as ASCII by the verification greps, and a stray high byte in a source
	//file is exactly what the CR check exists to catch in the other direction.
	ctMu = fromCharCode(181) + "m";
	ctLower = toLowerCase(ctUnit);
	if (ctLower != "um" && ctLower != ctMu && ctLower != "micron" && ctLower != "microns") return -1;
	if (ctPxW <= 0) return -1;

	ctTilePx = round(targetUm / ctPxW);
	if (ctTilePx < minPx) ctTilePx = minPx;
	return ctTilePx;
}
// ---- end of the measured block ----

function DeleteIfExists(p) {
	if (File.exists(p)) ok = File.delete(p);
}
function CsvSafe(s) {
	out = "" + s;
	out = replace(out, ",", "_");
	out = replace(out, "\"", "");
	out = replace(out, "\n", " ");
	return out;
}
function TimeStamp() {
	getDateAndTime(yr, mo, dow, dy, hr, mi, sc, ms);
	return "" + yr + "-" + IJ.pad(mo + 1, 2) + "-" + IJ.pad(dy, 2) + " " + IJ.pad(hr, 2) + ":" + IJ.pad(mi, 2) + ":" + IJ.pad(sc, 2);
}
function TimeShown(tsStamp) {
	if (!matches(tsStamp, "[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}(:[0-9]{2})?")) return tsStamp;
	tsHour = parseInt(substring(tsStamp, 11, 13));
	tsEnd = " AM";
	if (tsHour >= 12) tsEnd = " PM";
	if (tsHour > 12) tsHour = tsHour - 12;
	if (tsHour == 0) tsHour = 12;
	tsDate = substring(tsStamp, 0, 11);
	tsRest = substring(tsStamp, 13);
	return tsDate + d2s(tsHour, 0) + tsRest + tsEnd;
}
function JsQuote(s) {
	jqOut = "";
	//The line and paragraph separators end a literal: the script would not parse
	jqLs = fromCharCode(8232);
	jqPs = fromCharCode(8233);
	for (jqI = 0; jqI < lengthOf(s); jqI++) {
		jqC = substring(s, jqI, jqI + 1);
		if (jqC == "\\") jqC = "\\\\";
		if (jqC == "'") jqC = "\\'";
		if (jqC == "\n") jqC = "\\n";
		if (jqC == jqLs) jqC = "\\u2028";
		if (jqC == jqPs) jqC = "\\u2029";
		jqOut = jqOut + jqC;
	}
	return "'" + jqOut + "'";
}
function GetStoredParameter(lines, key) {
	for (i = 0; i < lines.length; i++) {
		if (startsWith(lines[i], key + "=")) {
			value = substring(lines[i], lengthOf(key) + 1);
			value = replace(value, "\r", "");
			return value;
		}
	}
	return "";
}
function CompositeIfPlain() {
	getDimensions(cipW, cipH, cipC, cipZ, cipT);
	if (cipC < 2) return;
	if (is("composite")) return;
	if (bitDepth() == 24) return;
	run("Make Composite", "display=Composite");
}
function ActualChannel(c) {
	if (c < 1) return 1;
	if (channelPosition[c-1] > 0) return channelPosition[c-1];
	return c;
}
function ChannelIsBrightfield(c) {
	if (indexOf(BrightfieldChannels, "," + d2s(c, 0) + ",") >= 0) return 1;
	return 0;
}
function ReportProgressStep(seen, total, shownStep, label, verb) {
	if (total < 1) return shownStep;
	/* These two constants are reciprocal and must stay so: 20 steps of 5% each.
	 * The step index below is multiplied by 5 to print, so changing one without
	 * the other does not error - it walks the readout past 100% or stops it
	 * short, and a progress bar that ends at 50% reads as a run that died.
	 */
	rptStep = floor(seen * 20 / total);
	/* The first item always prints, even at 0%, so the window is never blank
	 * while a long pass runs. Without this nothing appeared until the count
	 * crossed a step: on a 400-image conversion that was 39 images of an empty
	 * Log - the caller clears the window immediately before - through the
	 * longest unattended operation in the pipeline. An operator cannot tell
	 * that from a run that has hung.
	 *
	 * Returning rptStep unchanged on that first pass is what stops 0% printing
	 * twice: shownStep stays 0, so the next real advance to 5% still fires.
	 * Nested rather than && - the operators here do not short-circuit.
	 */
	if (rptStep <= shownStep) {
		if (seen > 1) return shownStep;
	}
	/* CLOSED AT 100%, NOT SHOWN AT IT: a finished pass
	 * leaves no readout behind, so the dialog that follows it is not answered
	 * beside a stale percentage. Nothing is lost: the readout clears itself on
	 * every step, so the Log holds only its own two lines here.
	 */
	if (rptStep >= 20) {
		CloseLogWindow();
		return rptStep;
	}
	//Asked before the print, because the print is what creates the window
	rptNew = !isOpen("Log");
	print("\\Clear");
	print(label);
	print(d2s(rptStep * 5, 0) + "% of images " + verb);
	/* PLACED ONCE A PASS, NOT ON EVERY STEP. PlaceLogWindow is an
	 * eval("script"), 230-440 ms each, and one placement holds: the geometry
	 * survives both a print and a close [rulebook, Window management]. Re-placing
	 * on each of twenty-one steps costs seconds a pass and moves nothing.
	 * It skips the eval when the Log is already in place.
	 *
	 * After the print, not before it: PlaceLogWindow is a no-op when there is no
	 * Log to move, and on the first progress line of a session there is not one
	 * until the print above creates it - which left every percent readout at the
	 * platform default, a narrow strip on Windows and full screen on macOS.
	 *
	 * The first line of a pass raises the toolbar, which carries ImageJ's own
	 * progress bar and status line - buried under images it says nothing - and
	 * RaiseMainWindow places the Log as it does. Once, not per step: a raise
	 * steals focus. A resumed pass starts part way, so its first line can arrive
	 * with seen above 1; if that line is what created the Log, it is placed here.
	 */
	if (seen <= 1) {
		RaiseMainWindow();
	} else if (rptNew) {
		PlaceLogWindow();
	}
	return rptStep;
}
function CloseLogWindow() {
	if (isOpen("Log")) print("\\Close");
}
function RaiseMainWindow() {
	/* Never add run("Main Window [enter]") here. It is not a
	 * valid command on macOS [TESTED on the platform] and aborts
	 * every macro at startup with "Unrecognized command". run() resolves its argument
	 * against a command table built from the menus as actually assembled, which is
	 * platform-conditional - so any run() naming a Window-menu item is suspect until
	 * tested on both. For a pure-IJM existence check, List.setCommands() then
	 * List.get(name) returns "" for an absent name.
	 */
	MainWindowW = 0;
	MainWindowH = 0;
	//"" + first: a null from call() is the number 0, and indexOf on a number aborts
	rmwRaw = "" + call("ij.IJ.getInstance");
	rmwBounds = FrameBounds(rmwRaw);
	if (rmwBounds == "") return;
	rmwParts = split(rmwBounds, ",x");
	rmwAt = rmwParts[0] + "," + rmwParts[1];
	if (rmwAt != "0,0") rmwOut = eval("script", "IJ.getInstance().setLocation(0, 0); '';");
	selectWindow("ImageJ");
	/* The width is measured, not assumed: the main window is the one thing on screen
	 * that does not scale with the monitor, its width being a fixed pixel count set by
	 * the toolbar, so no screen fraction can express "beside it". parseInt of an
	 * empty string gives NaN, which is read as "not measured".
	 */
	MainWindowW = parseInt(rmwParts[2]);
	MainWindowH = parseInt(rmwParts[3]);
	if (isNaN(MainWindowW)) MainWindowW = 0;
	if (isNaN(MainWindowH)) MainWindowH = 0;

	/* The Log is placed here, not at its own call sites, because its position is
	 * defined relative to the toolbar - it can only be placed once the toolbar has
	 * been pinned and measured. Co-locating them makes that ordering structural.
	 */
	PlaceLogWindow();
}
function PlaceLogWindow() {
	if (!isOpen("Log")) return;
	//The measured toolbar is preferred over the fractions, for the same reason as
	//PlaceTopOperatorDialog: the toolbar does not scale with the screen, so a
	//fraction cannot express "just below it".
	plwY = screenHeight * 0.12;
	if (MainWindowH > 0) plwY = MainWindowH + 8;
	plwW = screenWidth * 0.28;
	if (MainWindowW > 0) {
		plwW = MainWindowW;
		if (plwW > screenWidth * 0.28) plwW = screenWidth * 0.28;
	}
	plwH = screenHeight * 0.18;
	/* d2s to whole numbers before they reach JavaScript: setLocation and setSize are
	 * Java methods taking ints, and IJM arithmetic produces doubles. The same
	 * strings make the target, so it compares with what call() reads back.
	 */
	plwWant = "0," + d2s(plwY, 0) + "," + d2s(plwW, 0) + "x" + d2s(plwH, 0);
	plwRaw = "" + call("ij.WindowManager.getFrame", "Log");
	plwNow = FrameBounds(plwRaw);
	if (plwNow == plwWant) return;
	plwKept = call("java.lang.System.getProperty", "fluoromap.log.placed", "");
	if (plwKept == plwWant + "|" + plwNow) return;
	plwJS = "var f = WindowManager.getFrame('Log');"
		+ " if (f != null) { f.setLocation(0, " + d2s(plwY, 0) + ");"
		+ " f.setSize(" + d2s(plwW, 0) + ", " + d2s(plwH, 0) + "); } '';";
	plwOut = eval("script", plwJS);
	plwRaw = "" + call("ij.WindowManager.getFrame", "Log");
	plwNow = FrameBounds(plwRaw);
	//Assigned: a bare call() prints its result [rulebook, The parser]
	plwOld = call("java.lang.System.setProperty", "fluoromap.log.placed", plwWant + "|" + plwNow);
}
function FrameBounds(raw) {
	fbOpen = indexOf(raw, "[");
	if (fbOpen < 0) return "";
	fbParts = split(substring(raw, fbOpen + 1), ",");
	if (fbParts.length < 4) return "";
	if (indexOf(fbParts[3], "x") < 1) return "";
	fbOut = fbParts[1] + "," + fbParts[2] + "," + fbParts[3];
	return fbOut;
}
function PreviewTop() {
	ptTop = round(screenHeight * 0.02) + 200 + 12;
	if (MainWindowH > 0) {
		if (MainWindowH + 8 > ptTop) ptTop = MainWindowH + 8;
	}
	return ptTop;
}
function PreviewPark() {
	if (nImages == 0) return;
	ppId = getImageID();
	ppJS = "(function() { try {"
		+ " if (Packages.java.awt.GraphicsEnvironment.isHeadless()) return '';"
		+ " if (Packages.ij.IJ.getInstance() == null) return '';"
		+ " var imp = Packages.ij.WindowManager.getImage(" + d2s(ppId, 0) + ");"
		+ " if (imp == null || imp.getWindow() != null) return '';"
		+ " var ds = Packages.java.awt.GraphicsEnvironment.getLocalGraphicsEnvironment().getScreenDevices();"
		+ " var r = null;"
		+ " for (var i = 0; i < ds.length; i++) {"
		+ " var b = ds[i].getDefaultConfiguration().getBounds();"
		+ " r = (r == null) ? b : r.union(b); }"
		+ " if (r == null) return '';"
		+ " var x = (r.x + r.width + 400) | 0;"
		+ " var y = (r.y + r.height + 400) | 0;"
		+ " Packages.ij.gui.ImageWindow.setNextLocation(x, y);"
		+ " Packages.java.lang.System.setProperty('fluoromap.preview.park', x + ',' + y);"
		+ " return '' + x + ',' + y;"
		+ " } catch (e) { return ''; } })();";
	ppOut = eval("script", ppJS);
}
function PlaceImageAt(piaX, piaY, piaW, piaH, piaCentre) {
	piaPark = call("java.lang.System.getProperty", "fluoromap.preview.park", "");
	piaParked = 0;
	if (piaPark != "") {
		getLocationAndSize(piaNowX, piaNowY, piaNowW, piaNowH);
		piaAt = split(piaPark, ",");
		if (piaAt.length == 2) {
			if (piaNowX == parseInt(piaAt[0])) {
				if (piaNowY == parseInt(piaAt[1])) piaParked = 1;
			}
		}
	}
	if (piaParked == 0) {
		setLocation(piaX, piaY, piaW, piaH);
		if (piaCentre == 1) {
			getLocationAndSize(piaWinX, piaWinY, piaWinW, piaWinH);
			if (piaWinW < piaW) setLocation(piaX + round((piaW - piaWinW) / 2), piaY);
		}
		return;
	}
	//Fitted off the screens, at the size asked for
	setLocation(piaNowX, piaNowY, piaW, piaH);
	getLocationAndSize(piaWinX, piaWinY, piaWinW, piaWinH);
	piaToX = piaX;
	if (piaCentre == 1) {
		if (piaWinW < piaW) piaToX = piaX + round((piaW - piaWinW) / 2);
	}
	/* Then on, in one move. "| 0" makes the whole pixel setLocation's own int
	 * cast makes, so the place is the one the setLocation above would have
	 * given.
	 */
	piaId = getImageID();
	piaJS = "(function() { try {"
		+ " var imp = Packages.ij.WindowManager.getImage(" + d2s(piaId, 0) + ");"
		+ " if (imp != null && imp.getWindow() != null) imp.getWindow().setLocation(" + d2s(piaToX, 6) + " | 0, " + d2s(piaY, 6) + " | 0);"
		+ " Packages.ij.gui.ImageWindow.setNextLocation(null);"
		+ " } catch (e) { } return ''; })();";
	piaOut = eval("script", piaJS);
}
function PlaceAppraisalImage() {
	/* The left column belongs to the operator dialog, which PlaceOperatorDialog
	 * docks at x = 0. A dialog is as wide as its longest row of text, in PIXELS,
	 * and that width does not scale with the screen - so the column reserved for
	 * it is a pixel figure and not a fraction of the width. A fractional edge
	 * would let a wide dialog, such as the local thresholding preview's,
	 * grow past it and land
	 * on top of the picture it is asking about.
	 *
	 * 860 is an estimate, not a measurement: nothing in this language reports a
	 * dialog's width. The widest row in that dialog is a 30-character label, an
	 * 8-character field and a 68-character hint, which comes out near 800 px. If
	 * a dialog ever overruns it again, this is the one number to change.
	 *
	 * The clamp is for a screen narrow enough that the reserved column would take
	 * half of it. There the overlap cannot be avoided, and an image squeezed to
	 * nothing is worse than an image partly covered.
	 */
	paiX = 860;
	if (paiX > screenWidth * 0.5) paiX = screenWidth * 0.5;
	paiW = screenWidth - paiX - 20;
	//From the shared top to the step view's bottom - see PreviewTop
	paiY = PreviewTop();
	paiH = screenHeight * 0.97 - paiY;
	PlaceImageAt(paiX, paiY, paiW, paiH, 0);
}
function PlaceTallOperatorDialog() {
	Dialog.setLocation(screenWidth * 0.06, screenHeight * 0.04);
}
function StyleForAppraisal() {
	/* No outline here. autoBrightnessContrastFor reads an area selection as one,
	 * so a selection left on the image would set every channel's ceiling.
	 */
	run("Select None");
	StyleForAppraisalInOutline();
}
function StyleForAppraisalInOutline() {
	getDimensions(sfaW, sfaH, sfaC, sfaZ, sfaT);

	/* setDisplayMode throws on a single-image window, and Stack.setChannel
	 * clamps. A plain hyperstack with channels has no display mode either, and
	 * one display range and one LUT for all of them [rulebook, Stacks and
	 * hyperstacks]: it is styled on channel 1 and left there. A raw file is
	 * made a composite as it opens (OpenSource), so only an image a caller
	 * built arrives plain.
	 */
	sfaPlain = 0;
	if (sfaC < 2) sfaPlain = 1;
	if (!is("composite")) sfaPlain = 1;
	if (sfaPlain == 1) {
		if (sfaC > 1) Stack.setChannel(1);
		resetMinAndMax();
		autoBrightnessContrastFor(ChannelIsBrightfield(PlaneChannel(1)));
		run("Select None");
		return;
	}

	//Each channel is stretched on its own, so a dim channel is not left
	//invisible by a bright one sharing the display range
	for (sfaI = 0; sfaI < sfaC; sfaI++) {
		Stack.setChannel(sfaI + 1);
		resetMinAndMax();
		autoBrightnessContrastFor(ChannelIsBrightfield(PlaneChannel(sfaI + 1)));
	}
	Property.set("CompositeProjection", "Sum");
	Stack.setDisplayMode("composite");
	run("Select None");
}
function PlaneChannel(slot) {
	pcLab = getMetadata("Label");
	if (!startsWith(pcLab, "Channel")) return slot;
	pcN = parseInt(substring(pcLab, 7));
	if (isNaN(pcN)) return slot;
	return pcN;
}
function autoBrightnessContrast() {
	autoBrightnessContrastFor(0);
}
function autoBrightnessContrastFor(isBrightfield) {
	autoBrightnessRangeFor(isBrightfield);
	if (isBrightfield != 1) autoBrightnessCurve(0.5);
}
function autoBrightnessRangeFor(isBrightfield) {
	//An outline is an area: rectangle, oval, polygon, freehand, traced, composite
	abcType = selectionType();
	abcOutline = false;
	if (abcType >= 0) {
		if (abcType <= 4) abcOutline = true;
	}
	if (abcType == 9) abcOutline = true;

	if (!abcOutline) {
		if (abcType < 0) {
			autoBrightnessWholeFrame(isBrightfield, 1);
			return;
		}
		run("Select None");
		autoBrightnessWholeFrame(isBrightfield, 1);
		run("Restore Selection");
		return;
	}

	abcId = getImageID();
	abcBatch = is("Batch Mode");
	setBatchMode(true);
	Roi.copy;
	run("Select None");
	//The current plane only, uncropped: with no selection Duplicate takes the frame
	run("Duplicate...", "title=[Outline stretch]");
	Roi.paste;
	run("Make Inverse");
	if (selectionType() >= 0) run("Set...", "value=0");
	run("Select None");
	//The cleared outside stays in the mode (above)
	autoBrightnessWholeFrame(isBrightfield, 0);
	getMinAndMax(abcLo, abcHi);
	close();
	selectImage(abcId);
	setMinAndMax(abcLo, abcHi);
	Roi.paste;
	if (!abcBatch) setBatchMode(false);
}
function autoBrightnessWholeFrame(isBrightfield, skipZero) {
	autoThreshold = 5000;
	nPixels = getWidth() * getHeight();
	getHistogram(values, counts, 256);

	//Suppress any bin holding more than 1/10 of all pixels
	limit = nPixels / 10;
	for (b = 0; b < 256; b++) {
		if (counts[b] > limit) counts[b] = 0;
	}

	//Walk inward from both ends past noise-floor bins
	binCutoff = nPixels / autoThreshold;
	hmin = 0;
	while (hmin < 255 && counts[hmin] <= binCutoff) hmin++;
	hmax = 255;
	while (hmax > 0 && counts[hmax] <= binCutoff) hmax--;

	/* If dominant-bin suppression left too little signal - a heavily saturated image,
	 * where the suppressed peak was the signal - retry on the raw histogram.
	 */
	if (hmin >= hmax) {
		getHistogram(values, counts, 256);
		hmin = 0;
		while (hmin < 255 && counts[hmin] <= binCutoff) hmin++;
		hmax = 255;
		while (hmax > 0 && counts[hmax] <= binCutoff) hmax--;
	}

	//Nothing survived either pass. The frame has no range to set.
	if (hmin >= hmax) {
		resetMinAndMax();
		return;
	}
	abcLo = values[hmin];
	abcHi = values[hmax];

	//The knee and the percentile ceiling, at every depth that has a
	//value-indexed histogram, and never on brightfield
	abcDepth = bitDepth();
	abcKneeOn = 0;
	if (abcDepth == 8 || abcDepth == 16 || abcDepth == 24) abcKneeOn = 1;
	if (isBrightfield == 1) abcKneeOn = 0;
	if (abcKneeOn == 1) {
		abcBins = 256;
		if (abcDepth == 16) abcBins = 65536;
		getRawStatistics(abcN, abcMean, abcMin, abcMax);
		getHistogram(abcVals, abcCounts, abcBins);

		//The highest value strictly below the maximum: the ceiling taken off
		abcTop = abcMax;
		for (abcV = abcMax - 1; abcV >= abcMin; abcV--) {
			if (abcCounts[abcV] > 0) { abcTop = abcV; abcV = abcMin - 1; }
		}

		//Where the mode is looked for from: past 0 on a whole frame (above)
		abcFrom = abcMin;
		if (skipZero == 1) {
			if (abcFrom == 0) abcFrom = 1;
		}

		//A frame holding one value has no peak to walk off, and no floor to find
		if (abcTop > abcFrom) {
			abcMode = abcFrom;
			for (abcV = abcFrom; abcV <= abcTop; abcV++) {
				if (abcCounts[abcV] > abcCounts[abcMode]) abcMode = abcV;
			}
			abcLevel = abcCounts[abcMode] * 0.05;
			abcHold = 0;
			abcKnee = -1;
			for (abcV = abcMode; abcV <= abcTop; abcV++) {
				if (abcCounts[abcV] < abcLevel) {
					abcHold++;
					//The knee is the FIRST of the three, not the third
					if (abcHold >= 3) { abcKnee = abcV - 2; abcV = abcTop + 1; }
				} else {
					abcHold = 0;
				}
			}

			/* Or where the peak levels off, if that comes first (above). The
			 * peak's bright-side half-width w is the scale: from mode + w, the
			 * first value whose window (2w + 1 values centred on it) holds no
			 * more than the window w further up. Both sums slide one value a
			 * step; values above the top count as empty, so the saturated pile
			 * cannot read as a rise.
			 */
			abcHalf = abcCounts[abcMode] / 2;
			abcW = abcTop - abcMode;
			for (abcV = abcMode; abcV <= abcTop; abcV++) {
				if (abcCounts[abcV] < abcHalf) { abcW = abcV - abcMode; abcV = abcTop + 1; }
			}
			if (abcW < 2) abcW = 2;
			abcEnd = abcTop;
			if (abcKnee >= 0) abcEnd = abcKnee;
			abcStart = abcMode + abcW;
			if (abcStart < abcEnd) {
				abcNear = 0;
				for (abcU = abcStart - abcW; abcU <= abcStart + abcW; abcU++) {
					if (abcU <= abcTop) abcNear = abcNear + abcCounts[abcU];
				}
				abcFar = 0;
				for (abcU = abcStart; abcU <= abcStart + 2 * abcW; abcU++) {
					if (abcU <= abcTop) abcFar = abcFar + abcCounts[abcU];
				}
				for (abcV = abcStart; abcV < abcEnd; abcV++) {
					if (abcFar >= abcNear) {
						abcKnee = abcV;
						abcV = abcEnd;
					} else {
						abcNear = abcNear - abcCounts[abcV - abcW];
						abcU = abcV + abcW + 1;
						if (abcU <= abcTop) abcNear = abcNear + abcCounts[abcU];
						abcFar = abcFar - abcCounts[abcV];
						abcU = abcV + 2 * abcW + 1;
						if (abcU <= abcTop) abcFar = abcFar + abcCounts[abcU];
					}
				}
			}

			/* Or, with a dimmer peak below the mode, the valley between them,
			 * in place of either (above). The dark half-width runs from the mode
			 * down to the first value under half the modal count. From 1.5 of
			 * it below the mode down, the tallest value holding half the modal
			 * count or more is the dimmer peak, and the valley is the value with
			 * the fewest pixels from there up to the mode. Only on a mode of
			 * 1000 pixels or more: on fewer, one value's count is noisy enough
			 * that a dip and a rise by chance read as two peaks (above).
			 */
			abcDark = -1;
			if (abcCounts[abcMode] >= 1000) {
				for (abcV = abcMode - 1; abcV >= abcFrom; abcV--) {
					if (abcCounts[abcV] < abcHalf) { abcDark = abcV; abcV = abcFrom - 1; }
				}
			}
			if (abcDark >= abcFrom) {
				abcReach = abcMode - 1.5 * (abcMode - abcDark);
				abcDim = -1;
				for (abcV = abcFrom; abcV <= abcReach; abcV++) {
					if (abcCounts[abcV] >= abcHalf) {
						if (abcDim < 0) abcDim = abcV;
						if (abcCounts[abcV] > abcCounts[abcDim]) abcDim = abcV;
					}
				}
				if (abcDim >= 0) {
					abcKnee = abcDim;
					for (abcV = abcDim; abcV <= abcMode; abcV++) {
						if (abcCounts[abcV] < abcCounts[abcKnee]) abcKnee = abcV;
					}
				}
			}

			/* RAISE ONLY. A knee below the inward walk's floor means that walk had
			 * already cleared the background, and lowering it would put back
			 * exactly the stretch this exists to remove. The walk never ends
			 * inside the peak either, so the two cannot fight.
			 */
			if (abcKnee > abcLo) abcLo = abcKnee;
		}

		/* The ceiling: the 99.5th percentile of the pixels above the floor and
		 * below the top value (above), the lowest value with no more than 0.5%
		 * of them above it. Counted down from the top, so only the top
		 * half-percent is walked; the pixels counted are the frame less those
		 * at or below the floor and those on the top value. The floor is
		 * rounded as setMinAndMax stores it at 16 bit [rulebook], so the count
		 * starts where the display does.
		 */
		abcFloor = round(abcLo);
		abcBelow = 0;
		for (abcV = abcMin; abcV <= abcFloor; abcV++) {
			if (abcV <= abcMax) abcBelow = abcBelow + abcCounts[abcV];
		}
		abcAbove = abcN - abcBelow;
		if (abcTop < abcMax) {
			if (abcMax > abcFloor) abcAbove = abcAbove - abcCounts[abcMax];
		}
		if (abcAbove > 0) {
			abcAllow = abcAbove * 0.005;
			abcTail = 0;
			abcCeil = abcTop;
			for (abcV = abcTop; abcV > abcFloor + 1; abcV--) {
				if (abcTail + abcCounts[abcV] <= abcAllow) {
					abcTail = abcTail + abcCounts[abcV];
					abcCeil = abcV - 1;
				} else {
					abcV = abcFloor;
				}
			}
			abcHi = abcCeil;
		}
	}

	/* An empty frame's floor can clear its own ceiling. Rendering it black is
	 * the right answer, and setMinAndMax still needs a range to say so - a
	 * collapsed one throws.
	 */
	if (abcHi <= abcLo) abcHi = abcLo + 1;
	setMinAndMax(abcLo, abcHi);
}
function autoBrightnessCurve(abgGamma) {
	if (bitDepth() == 24) return;
	getLut(abgR, abgG, abgB);
	abgR0 = abgR[0];
	abgG0 = abgG[0];
	abgB0 = abgB[0];
	abgDR = abgR[255] - abgR0;
	abgDG = abgG[255] - abgG0;
	abgDB = abgB[255] - abgB0;
	//How far along the line each entry is, read off the channel that moves most
	abgWide = abs(abgDR);
	if (abs(abgDG) > abgWide) abgWide = abs(abgDG);
	if (abs(abgDB) > abgWide) abgWide = abs(abgDB);
	if (abgWide < 8) return;
	abgOn = 1;
	abgLast = 0;
	for (abgI = 0; abgI < 256; abgI++) {
		if (abs(abgDR) == abgWide) abgT = (abgR[abgI] - abgR0) / abgDR;
		else if (abs(abgDG) == abgWide) abgT = (abgG[abgI] - abgG0) / abgDG;
		else abgT = (abgB[abgI] - abgB0) / abgDB;
		if (abgT < abgLast - 0.02) abgOn = 0;
		abgLast = abgT;
		if (abs(abgR[abgI] - (abgR0 + abgDR * abgT)) > 2) abgOn = 0;
		if (abs(abgG[abgI] - (abgG0 + abgDG * abgT)) > 2) abgOn = 0;
		if (abs(abgB[abgI] - (abgB0 + abgDB * abgT)) > 2) abgOn = 0;
		if (abgOn == 0) abgI = 256;
	}
	if (abgOn == 0) return;
	getMinAndMax(abgLo, abgHi);
	for (abgI = 0; abgI < 256; abgI++) {
		abgP = pow(abgI / 255, abgGamma);
		abgR[abgI] = round(abgR0 + abgDR * abgP);
		abgG[abgI] = round(abgG0 + abgDG * abgP);
		abgB[abgI] = round(abgB0 + abgDB * abgP);
	}
	setLut(abgR, abgG, abgB);
	setMinAndMax(abgLo, abgHi);
}
function EndOfRun(eorTitle, eorBody, eorNotes, eorMore) {
	eorRoot = getArgument();
	eorPath = "";
	if (eorRoot != "") {
		if (!endsWith(eorRoot, "/")) eorRoot = eorRoot + "/";
		eorPath = eorRoot + "Shared scripts/End of run.js";
		if (!File.exists(eorPath)) eorPath = "";
	}
	eorOut = "ERROR|no window";
	if (eorPath != "") {
		eorSource = File.openAsString(eorPath);
		eorSpec = "{title: " + EndOfRunQuote(eorTitle) + ", body: " + EndOfRunQuote(eorBody)
			+ ", notes: " + EndOfRunQuote(eorNotes) + ", scripted: ''" + eorMore + "}";
		eorCode = eorSource + "\n(function() { try { return '' + EndOfRun.show(" + eorSpec
			+ "); } catch (e) { return 'ERROR|' + e; } })();";
		eorOut = eval("script", eorCode);
	}
	/* An answer that is none fails too: a script that does not parse comes back
	 * from eval as "", and the run ended with no window at all
	 */
	eorFailed = startsWith(eorOut, "ERROR|");
	if (eorOut == "") eorFailed = true;
	if (eorFailed) {
		eorText = eorBody;
		if (eorNotes != "") eorText = eorText + "\n \n" + eorNotes;
		waitForUser(eorTitle, eorText);
	}
}
function EndOfRunQuote(s) {
	eqOut = "";
	//The line and paragraph separators end a literal: the script would not parse
	eqLs = fromCharCode(8232);
	eqPs = fromCharCode(8233);
	for (eqI = 0; eqI < lengthOf(s); eqI++) {
		eqC = substring(s, eqI, eqI + 1);
		if (eqC == "\\") eqC = "\\\\";
		if (eqC == "'") eqC = "\\'";
		if (eqC == "\n") eqC = "\\n";
		if (eqC == "\r") eqC = "";
		if (eqC == eqLs) eqC = "\\u2028";
		if (eqC == eqPs) eqC = "\\u2029";
		eqOut = eqOut + eqC;
	}
	return "'" + eqOut + "'";
}
