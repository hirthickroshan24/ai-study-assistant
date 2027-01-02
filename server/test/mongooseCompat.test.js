/**
 * Checks what Mongoose sends to the MongoDB driver, and how it reads stored documents.
 * The driver calls are stubbed, so no database is needed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Deck } from '../src/models/Deck.js';
import { Flashcard } from '../src/models/Flashcard.js';
import { StudyActivity } from '../src/models/StudyActivity.js';
import { StudyMaterial } from '../src/models/StudyMaterial.js';
import { User } from '../src/models/User.js';

const id = (c) => c.repeat(24);
const oid = (c) => new mongoose.Types.ObjectId(id(c));

/** Replaces one driver method for one call and returns the arguments it received. */
async function capture(Model, method, result, run) {
  const original = Model.collection[method];
  let args;
  Model.collection[method] = async (...received) => {
    args = received;
    return result;
  };
  try {
    await run();
  } finally {
    Model.collection[method] = original;
  }
  return args;
}

const ok = { acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };

test('updates that return a document ask the driver for the updated version', async () => {
  const [filter, update, options] = await capture(Deck, 'findOneAndUpdate', null, () =>
    Deck.findOneAndUpdate(
      { _id: id('b'), owner: id('a') },
      { $set: { title: '  New  ' } },
      { returnDocument: 'after', runValidators: true }
    )
  );
  assert.equal(options.returnDocument, 'after');
  assert.ok(filter.owner instanceof mongoose.Types.ObjectId);
  assert.equal(update.$set.title, 'New');
  assert.ok(update.$set.updatedAt instanceof Date);
});

test('upserts still apply schema defaults to the inserted record', async () => {
  const [, update, options] = await capture(StudyActivity, 'updateOne', ok, () =>
    StudyActivity.updateOne(
      { owner: id('a'), type: 'flashcard_reviewed', deck: id('b'), bucket: 1 },
      { $inc: { count: 1 }, $set: { title: 'Deck' } },
      { upsert: true }
    )
  );
  assert.equal(options.upsert, true);
  assert.equal(update.$setOnInsert.quiz, null);
});

test('saving study material still checks the stored version', async () => {
  const doc = StudyMaterial.hydrate({
    _id: oid('c'), owner: oid('a'), deck: oid('b'), note: oid('d'), mode: 'exam', content: 'old', __v: 4,
  });
  doc.content = 'new';
  const [filter, update] = await capture(StudyMaterial, 'updateOne', ok, () => doc.save());
  assert.equal(filter.__v, 4);
  assert.equal(update.$inc.__v, 1);
  assert.equal(update.$set.content, 'new');
});

test('a stale study material save raises VersionError', async () => {
  const doc = StudyMaterial.hydrate({
    _id: oid('c'), owner: oid('a'), deck: oid('b'), note: oid('d'), mode: 'exam', __v: 1,
  });
  doc.content = 'new';
  await assert.rejects(
    capture(StudyMaterial, 'updateOne', { ...ok, matchedCount: 0, modifiedCount: 0 }, () => doc.save()),
    { name: 'VersionError' }
  );
});

test('documents saved before newer fields existed still load', () => {
  const card = Flashcard.hydrate({
    _id: oid('c'), owner: oid('a'), deck: oid('b'), note: oid('d'), question: 'q', answer: 'a',
  }).toJSON();
  assert.equal(card.bookmarked, false);
  assert.equal(card.repetitions, 0);
  const user = User.hydrate({ _id: oid('a'), name: 'A', email: 'a@b.co' });
  assert.equal(user.toJSON().streak, 0);
});

test('validation and unique indexes are unchanged', async () => {
  await assert.rejects(new Deck({ owner: id('a'), title: 'x'.repeat(121) }).validate(), /title/);
  assert.ok(User.schema.path('email').options.unique);
  assert.ok(StudyMaterial.schema.indexes().some(([keys, o]) => keys.note && keys.mode && o.unique));
});
