/**
 * Templates.js — WhatsApp message templates (Templates tab).
 */

/** input: { id?, name, body }. Name must be unique (case-insensitive). */
function saveTemplate(input) {
  input = input || {};
  return withLock_(function () {
    var name = String(input.name || '').trim();
    var body = String(input.body || '');
    if (!name) return { ok: false, error: 'Please enter a template name.' };
    if (!body.trim()) return { ok: false, error: 'The message is empty.' };
    var all = readTable_('Templates');
    var clash = all.filter(function (t) { return t.name.toLowerCase() === name.toLowerCase() && t.id !== input.id; })[0];
    if (clash) return { ok: false, error: 'A template called "' + clash.name + '" already exists.' };

    var t = { id: input.id || newId_(), name: name, body: body };
    if (input.id && findRow_('Templates', input.id) === -1) return { ok: false, error: 'Template not found. Reload the app.' };
    upsertRecord_('Templates', t);
    return { ok: true, template: t };
  });
}

function deleteTemplate(id) {
  return withLock_(function () {
    var row = findRow_('Templates', id);
    if (row === -1) return { ok: false, error: 'Template not found. Reload the app.' };
    getSheet_('Templates').deleteRow(row);
    return { ok: true, id: id };
  });
}
