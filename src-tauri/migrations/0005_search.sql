-- 0005: full-text search over video titles and notes. Never edit this file after it has been
-- released.

-- The trigram tokenizer finds any part of a word of 3+ characters, in any language (also text
-- without spaces, like Chinese or Japanese); shorter search words are looked up with LIKE.
-- The index has its own copy of the text, keyed by the item id: rowids can change (VACUUM).
CREATE VIRTUAL TABLE search_index USING fts5(
  item_id UNINDEXED,
  video_title,
  note_markdown,
  tokenize = 'trigram'
);

INSERT INTO search_index (item_id, video_title, note_markdown)
  SELECT id, video_title, note_markdown FROM lesson_items;

CREATE TRIGGER search_index_insert AFTER INSERT ON lesson_items BEGIN
  INSERT INTO search_index (item_id, video_title, note_markdown)
    VALUES (new.id, new.video_title, new.note_markdown);
END;

CREATE TRIGGER search_index_update AFTER UPDATE OF video_title, note_markdown ON lesson_items BEGIN
  UPDATE search_index SET video_title = new.video_title, note_markdown = new.note_markdown
    WHERE item_id = old.id;
END;

-- Also runs for videos deleted together with their lesson (ON DELETE CASCADE)
CREATE TRIGGER search_index_delete AFTER DELETE ON lesson_items BEGIN
  DELETE FROM search_index WHERE item_id = old.id;
END;
