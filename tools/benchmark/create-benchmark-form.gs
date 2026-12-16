/**
 * Megacity Tycoon: creates the benchmark Google Form and a Google Sheet that collects every
 * result, in your own Google account. Run it once.
 *
 *   1. Open https://script.google.com and click "New project".
 *   2. Delete what is in the editor, paste this whole file, and click Save.
 *   3. Pick createBenchmarkForm in the toolbar and click Run. Allow access when Google asks
 *      (it needs to create a Form and a Sheet in your Drive).
 *   4. Open "Execution log": it prints the form's edit link, the sheet's link, and the
 *      GAME LINK. Paste the game link into BENCHMARK_FORM_URL in src/bench/send-results.js.
 *
 * The game link is pre-filled: the game puts each number of the player's last benchmark into its
 * question ({avgFps}, {gpu}, …), and the player clicks Submit. One Sheet row per result, one
 * column per question, the same columns as benchmark-results.csv.
 * The keys below must match CSV_COLUMNS in src/bench/results.js.
 */
var FIELDS = [
    ['date', 'Date (UTC)'],
    ['gameVersion', 'Game version'],
    ['benchVersion', 'Benchmark version'],
    ['avgFps', 'Avg FPS'],
    ['low1Fps', '1% low FPS'],
    ['minFps', 'Min FPS'],
    ['maxFps', 'Max FPS'],
    ['avgMs', 'Avg frame ms'],
    ['worstMs', 'Worst frame ms'],
    ['frames', 'Frames'],
    ['seconds', 'Seconds'],
    ['quality', 'Graphics quality'],
    ['renderWidth', '3D view width'],
    ['renderHeight', '3D view height'],
    ['windowMode', 'Window mode'],
    ['fpsCap', 'FPS limit (0 = none)'],
    ['boardFx', 'Board animations'],
    ['networkTraffic', 'Network traffic'],
    ['cpu', 'CPU'],
    ['cores', 'CPU threads'],
    ['ramGb', 'RAM (GB)'],
    ['gpu', 'GPU'],
    ['graphicsApi', 'Graphics API'],
    ['gpuDriver', 'GPU driver'],
    ['os', 'OS']
];

function createBenchmarkForm() {
  var form = FormApp.create('Megacity Tycoon: benchmark results');
  form.setDescription('Your benchmark result, filled in by the game. Check it and click Submit. ' +
    'It has no names: only frame rates, graphics settings and the CPU, GPU, RAM and Windows version. ' +
    'It helps set the system requirements on the game page.');
  form.setCollectEmail(false);
  form.setProgressBar(false);
  form.setConfirmationMessage('Thanks! Your result helps set the system requirements.');

  var prefill = form.createResponse();
  FIELDS.forEach(function (f) {
    var item = form.addTextItem().setTitle(f[1]).setHelpText('Filled in by the game.');
    prefill.withItemResponse(item.createResponse('{' + f[0] + '}'));
  });
  form.addTextItem()
    .setTitle('PC or laptop model (optional)')
    .setHelpText('E.g. "Fujitsu Lifebook U7511" or "desktop, self-built".');
  form.addParagraphTextItem()
    .setTitle('Anything else? (optional)')
    .setHelpText('Did the game feel smooth? Was anything else running (stream, browser)?');

  var sheet = SpreadsheetApp.create('Megacity Tycoon: benchmark results (answers)');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());

  Logger.log('Edit the form:   ' + form.getEditUrl());
  Logger.log('Results sheet:   ' + sheet.getUrl());
  Logger.log('GAME LINK (paste into src/bench/send-results.js): ' + prefill.toPrefilledUrl());
}
