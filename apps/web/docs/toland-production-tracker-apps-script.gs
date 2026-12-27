/**
 * TOLAND PRODUCTION TRACKER — 2-WAY LIVE SYNC APPS SCRIPT
 * Paste into Toland_Production_Tracker -> Extensions -> Apps Script
 * Deploy as Web App (Execute as: Me, Who has access: Anyone)
 * Set Script Properties:
 *   TOLAND_APP_URL = "https://toland-web.onrender.com/api/admin/erp/sheets-webhook"
 *   TOLAND_SHEETS_SECRET = "<same as GOOGLE_SHEETS_SYNC_SECRET in Render>"
 */

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents || '{}');
    var props = PropertiesService.getScriptProperties();
    var expectedSecret = props.getProperty('TOLAND_SHEETS_SECRET') || '';
    if (expectedSecret && payload.secret !== expectedSecret) {
      return ContentService.createTextOutput(JSON.stringify({ error: 'Unauthorized' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (payload.mode === 'row_sync') {
      var sheet = ss.getSheetByName(payload.tab_name) || ss.insertSheet(payload.tab_name);
      var rowKey = String(payload.row_key || payload.app_record_id || '');
      var fields = payload.fields || {};
      var keys = Object.keys(fields);

      if (sheet.getLastRow() === 0) {
        sheet.appendRow(['App_Record_ID', 'Sync_Key'].concat(keys).concat(['Updated_At']));
      }

      var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      var idCol = headers.indexOf('App_Record_ID') + 1;
      var keyCol = headers.indexOf('Sync_Key') + 1;
      var targetRow = -1;

      if (sheet.getLastRow() > 1 && (idCol > 0 || keyCol > 0)) {
        var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
        for (var r = 0; r < data.length; r++) {
          if ((idCol > 0 && String(data[r][idCol - 1]) === String(payload.app_record_id)) ||
              (keyCol > 0 && String(data[r][keyCol - 1]) === rowKey)) {
            targetRow = r + 2;
            break;
          }
        }
      }

      var rowValues = headers.map(function (h) {
        if (h === 'App_Record_ID') return payload.app_record_id;
        if (h === 'Sync_Key') return rowKey;
        if (h === 'Updated_At') return payload.synced_at;
        return fields.hasOwnProperty(h) ? fields[h] : '';
      });

      props.setProperty('TOLAND_SYNC_LOCK', String(Date.now()));
      if (targetRow > 0) {
        sheet.getRange(targetRow, 1, 1, rowValues.length).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }

      return ContentService.createTextOutput(JSON.stringify({ success: true, sheetUrl: ss.getUrl() }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({ success: true, sheetUrl: ss.getUrl() }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function onSheetEditTrigger(e) {
  if (!e || !e.range) return;
  var props = PropertiesService.getScriptProperties();
  var lockTs = Number(props.getProperty('TOLAND_SYNC_LOCK') || '0');
  if (Date.now() - lockTs < 3000) return; // Prevent App -> Sheet -> App loop

  var sheet = e.range.getSheet();
  var row = e.range.getRow();
  if (row <= 1) return;

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var values = sheet.getRange(row, 1, 1, sheet.getLastColumn()).getValues()[0];
  var fields = {};
  var appRecordId = '';
  var rowKey = '';

  for (var i = 0; i < headers.length; i++) {
    var h = String(headers[i] || '').trim();
    if (!h) continue;
    if (h === 'App_Record_ID') appRecordId = String(values[i] || '');
    else if (h === 'Sync_Key') rowKey = String(values[i] || '');
    else fields[h] = values[i];
  }

  var appUrl = props.getProperty('TOLAND_APP_URL');
  var secret = props.getProperty('TOLAND_SHEETS_SECRET') || '';
  if (!appUrl) return;

  UrlFetchApp.fetch(appUrl, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-toland-sheets-secret': secret },
    payload: JSON.stringify({
      source: 'google_sheet',
      tab_name: sheet.getName(),
      app_record_id: appRecordId || null,
      row_key: rowKey || null,
      fields: fields
    }),
    muteHttpExceptions: true
  });
}
