// Card use-cases shared by the REST API and the MCP tools. All input text passes through
// fields.clean() (redaction + limits) here, so no write path can skip it. After each
// change an event is published for the live board (the SSE handler renders it per viewer).
import { transaction } from '../store/db.js';
import { getUser } from '../store/users.js';
import { findByKey, getCardRow, listBoard, listMyActive, publicCard, sweepExpired } from '../store/cards-read.js';
import { deleteCard, insertCard, moveCard, promote, setPinned, updateCard } from '../store/cards-write.js';
import * as f from './fields.js';

const notFound = () => Object.assign(new Error('Card not found, or it is not yours to change'), { status: 404 });

export function createCardService({ db, redact, events, ttlHours }) {
  // Cleans whichever fields are present; returns { values, fired }.
  function build(input, { allowedStages = f.STAGES, requireTitle = false } = {}) {
    const values = {};
    const fired = new Set();
    const text = (field, opts) => {
      if (input[field] === undefined && !opts?.required) return;
      const { value, fired: hit } = f.clean(redact, field, input[field], opts);
      hit.forEach((h) => fired.add(h));
      values[field] = value || (field === 'summary' ? '' : null);
    };
    if (input.stage !== undefined) values.stage = f.stage(input.stage, allowedStages);
    text('title', { truncate: false, required: requireTitle });
    if (input.title !== undefined && !values.title) throw new f.ValidationError('title cannot be empty');
    text('summary');
    text('blocker_note');
    text('outcome');
    if (input.timebox_date !== undefined) values.timebox_date = f.timeboxDate(input.timebox_date);
    if (input.expected_output !== undefined) values.expected_output = f.expectedOutput(input.expected_output);
    return { values, fired: [...fired] };
  }

  const view = (id, viewerId) => {
    const row = getCardRow(db, id);
    return row ? publicCard(row, viewerId, ttlHours) : null;
  };
  const changed = (id) => events.emit('change', { type: 'upsert', id });

  return {
    board: (viewerId) => listBoard(db, viewerId, ttlHours),
    myActive: (userId) => listMyActive(db, userId, ttlHours),
    view,

    createTeam(userId, input) {
      const { values, fired } = build({ stage: 'backlog', ...input }, { requireTitle: true });
      const id = insertCard(db, userId, 'team', null, values);
      changed(id);
      return { card: view(id, userId), redacted: fired };
    },

    edit(userId, id, input) {
      const { values, fired } = build(input);
      if (!updateCard(db, userId, id, values)) throw notFound();
      changed(id);
      return { card: view(id, userId), redacted: fired };
    },

    move(userId, id, { stage, before_id: beforeId, after_id: afterId }) {
      if (!moveCard(db, userId, id, f.stage(stage), beforeId, afterId)) throw notFound();
      changed(id);
      return { card: view(id, userId) };
    },

    pin(userId, id, pinned) {
      if (!setPinned(db, userId, id, Boolean(pinned))) throw notFound();
      changed(id);
      return { card: view(id, userId) };
    },

    promote(userId, id) {
      if (!promote(db, userId, id)) throw notFound();
      changed(id);
      return { card: view(id, userId) };
    },

    remove(userId, id) {
      if (!deleteCard(db, userId, id)) throw notFound();
      events.emit('change', { type: 'delete', id });
    },

    // MCP: idempotent upsert keyed on (user, workstream_key). Paused users get a no-op.
    syncFocus(userId, input) {
      if (getUser(db, userId)?.sync_paused) return { action: 'paused' };
      const key = f.workstreamKey(redact, input.workstream_key);
      const { values, fired } = build({
        // Omitted optional fields keep their current value on update.
        stage: input.stage, title: input.title, summary: input.summary,
        blocker_note: input.stage === 'blocked' ? input.blocker ?? '' : null,
        timebox_date: input.timebox_date, expected_output: input.expected_output,
      }, { allowedStages: f.AMBIENT_STAGES, requireTitle: true });
      const result = transaction(db, () => {
        sweepExpired(db, ttlHours); // an expired card is gone for good, never revived
        const existing = findByKey(db, userId, key);
        if (existing) {
          updateCard(db, userId, existing.id, values);
          return { action: 'updated', id: existing.id };
        }
        return { action: 'created', id: insertCard(db, userId, 'ambient', key, values) };
      });
      changed(result.id);
      return { action: result.action, card: view(result.id, userId), redacted: fired };
    },

    // MCP: close a workstream — done with an outcome, or deleted outright when discard is set.
    closeFocus(userId, { workstream_key: rawKey, outcome, discard }) {
      if (getUser(db, userId)?.sync_paused) return { action: 'paused' };
      const key = f.workstreamKey(redact, rawKey);
      const existing = findByKey(db, userId, key);
      if (!existing) return { action: 'not-found' };
      if (discard) {
        deleteCard(db, userId, existing.id);
        events.emit('change', { type: 'delete', id: existing.id });
        return { action: 'deleted' };
      }
      const { values, fired } = build({ stage: 'done', outcome: outcome ?? '', blocker_note: null });
      updateCard(db, userId, existing.id, values);
      changed(existing.id);
      return { action: 'done', card: view(existing.id, userId), redacted: fired };
    },
  };
}
