/**
 * Megacity Tycoon: creates the playtest feedback Google Form and a Google Sheet that collects
 * every answer, in your own Google account. Run it once.
 *
 *   1. Open https://script.google.com and click "New project".
 *   2. Delete what is in the editor, paste this whole file, and click Save.
 *   3. Pick createFeedbackForm in the toolbar and click Run. Allow access when Google asks
 *      (it needs to create a Form and a Sheet in your Drive).
 *   4. Open "Execution log": it prints the form's edit link, the sheet's link, and the
 *      GAME LINK. Paste the game link into FEEDBACK_FORM_URL in src/feedback.js.
 *
 * The game link is a pre-filled link: the game puts its version into the "Game version" question,
 * so each answer says which build was played. You can edit the questions in Forms afterwards;
 * the sheet keeps up (new questions become new columns).
 */
function createFeedbackForm() {
  var form = FormApp.create('Megacity Tycoon: playtest feedback');
  form.setDescription('Thanks for playtesting Megacity Tycoon! This takes about 3 minutes. ' +
    'Only the first three questions are required.');
  form.setCollectEmail(false);
  form.setProgressBar(false);
  form.setConfirmationMessage('Thanks a lot! Your feedback helps make the game better.');

  // The four questions asked for.
  form.addMultipleChoiceItem()
    .setTitle('Are the rules easy to understand?')
    .setChoiceValues(['Yes, right away', 'Mostly, after a turn or two', 'Some parts were confusing', 'No, I was lost'])
    .setRequired(true);
  form.addScaleItem()
    .setTitle('How was the experience?')
    .setHelpText('5 is amazing, 1 is virtually unusable.')
    .setBounds(1, 5)
    .setLabels('Virtually unusable', 'Amazing')
    .setRequired(true);
  form.addMultipleChoiceItem()
    .setTitle('Did you have fun?')
    .setChoiceValues(['Yes, a lot', 'Yes, somewhat', 'Not really', 'No'])
    .setRequired(true);
  form.addParagraphTextItem()
    .setTitle('Do you have any suggestions?');

  // A few extras that make the answers easier to act on.
  form.addParagraphTextItem()
    .setTitle('Which rules or screens were confusing?')
    .setHelpText('Leave empty if nothing was.');
  form.addParagraphTextItem()
    .setTitle('Did you run into any bugs or crashes?')
    .setHelpText('What happened, and what were you doing just before?');
  form.addMultipleChoiceItem()
    .setTitle('How many people played at the PC (not counting bots)?')
    .setChoiceValues(['1', '2', '3', '4 or more']);
  form.addCheckboxItem()
    .setTitle('Which game mode(s) did you play?')
    .setChoiceValues(['Quick', 'Full', 'Classic', 'Not sure'])
    .showOtherOption(true);
  form.addMultipleChoiceItem()
    .setTitle('Did you finish a whole game?')
    .setChoiceValues(['Yes', 'No, I stopped partway']);
  var version = form.addTextItem()
    .setTitle('Game version')
    .setHelpText('Filled in by the game. Leave as it is.');

  // Answers go to a new Google Sheet, one row per response.
  var sheet = SpreadsheetApp.create('Megacity Tycoon: playtest feedback (answers)');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());

  var gameLink = form.createResponse()
    .withItemResponse(version.createResponse('{version}'))
    .toPrefilledUrl();

  Logger.log('Edit the form:   ' + form.getEditUrl());
  Logger.log('Answers sheet:   ' + sheet.getUrl());
  Logger.log('Share link:      ' + form.getPublishedUrl());
  Logger.log('GAME LINK (paste into src/feedback.js): ' + gameLink);
}
