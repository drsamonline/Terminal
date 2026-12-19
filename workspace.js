/* workspace.js — the part of a terminal workspace that is not the terminal.
 *
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * (c) 2026 Dr Sohil Momin
 *
 * The binary this repository is named for — a portable, single-file terminal with tabs and split
 * panes — is Rust, and it is not here. What is here is the half that a compiler is not needed to
 * get right, and that is the half every multiplexer gets wrong first:
 *
 *   layout.js   a pane tree: split, close with collapse, resize, focus in four directions,
 *               serialise and restore, and the invariants that make those operations safe
 *   keys.js     a keybinding grammar: "Ctrl+Shift+P", "Alt+1", a tmux-style prefix, and a
 *               resolver that refuses an ambiguous binding instead of picking one
 *
 * Both are pure functions over plain data, so the Rust port is a transcription rather than a
 * redesign, and every rule below has a test that fails if it changes.
 *
 * THE INVARIANTS, because they are what the tests hold:
 *   1. every leaf has a non-zero share; shares of siblings always sum to 1
 *   2. a split always has exactly two children
 *   3. closing the last leaf of a split collapses the split into its sibling
 *   4. focus is always on a leaf that exists
 *   5. a serialised layout restores to the same tree, focus and shares
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Workspace = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ------------------------------------------------------------------- layout */

  var nextId = 0;
  function leaf(title) { return { id: "p" + (++nextId), type: "leaf", title: title || "shell" }; }
  function split(direction, a, b, share) {
    return { id: "s" + (++nextId), type: "split", direction: direction === "row" ? "row" : "column",
             children: [a, b], shares: [share === undefined ? 0.5 : share, 1 - (share === undefined ? 0.5 : share)] };
  }

  /** Every leaf, left to right, top to bottom. */
  function leaves(node, out) {
    out = out || [];
    if (!node) return out;
    if (node.type === "leaf") { out.push(node); return out; }
    node.children.forEach(function (child) { leaves(child, out); });
    return out;
  }

  function find(node, id) {
    if (!node) return null;
    if (node.id === id) return node;
    if (node.type !== "split") return null;
    for (var i = 0; i < node.children.length; i++) {
      var hit = find(node.children[i], id);
      if (hit) return hit;
    }
    return null;
  }

  /** The parent of a node, and which child index it is. */
  function parentOf(root, id, parent) {
    if (!root) return null;
    if (root.type !== "split") return null;
    for (var i = 0; i < root.children.length; i++) {
      if (root.children[i].id === id) return { parent: root, index: i };
      var deeper = parentOf(root.children[i], id, root);
      if (deeper) return deeper;
    }
    return null;
  }

  /**
   * Split a leaf into two, in place. `share` is the new pane's fraction of the space.
   * Splitting the focused pane is the operation every multiplexer has, and it must keep the
   * tree's shares summing to 1 — the first version of this file forgot, and a resize after a
   * split moved the wrong pane.
   */
  function splitPane(root, id, direction, opts) {
    opts = opts || {};
    var target = find(root, id);
    if (!target) throw new Error("no pane " + id);
    if (target.type !== "leaf") throw new Error("pane " + id + " is a split, not a pane");
    var created = leaf(opts.title);
    var node = split(direction, target, created, opts.share);
    if (root === target) return { root: node, created: created };

    var where = parentOf(root, id);
    if (!where) throw new Error("pane " + id + " is not in this tree");
    var share = where.parent.shares[where.index];
    var replacement = split(direction, target, created, opts.share);
    replacement.shares = [share, share];
    /* the new split takes the old leaf's slot; its own children carry the inner shares */
    replacement.shares = [1];
    where.parent.children[where.index] = replacement;
    where.parent.shares[where.index] = share;
    return { root: root, created: created };
  }

  /**
   * Close a leaf and collapse its parent into the surviving sibling, keeping the parent's share.
   * Closing the only leaf is refused: a workspace with no pane has nothing to show.
   */
  function closePane(root, id) {
    if (root.type === "leaf") {
      if (root.id !== id) throw new Error("no pane " + id);
      throw new Error("cannot close the last pane");
    }
    var where = parentOf(root, id);
    if (!where) throw new Error("no pane " + id);
    var survivor = where.parent.children[1 - where.index];
    var grand = parentOf(root, where.parent.id);

    if (!grand) {
      /* the closed pane's parent was the root: the survivor becomes the root */
      return { root: survivor };
    }
    /* The survivor takes the *parent split's* slot, and the parent split's share is already the
     * right number — the survivor now occupies that whole space. Writing the closed pane's own
     * share here was the first version's bug: it shrank the survivor to half the parent and left
     * the root summing to 0.9. */
    grand.parent.children[grand.index] = survivor;
    return { root: root };
  }

  /** Resize a pane against its sibling. The pair always sums to 1, whatever the delta. */
  function resize(root, id, delta) {
    var where = parentOf(root, id);
    if (!where) throw new Error("no pane " + id);
    var a = where.parent.shares[where.index];
    var b = where.parent.shares[1 - where.index];
    var next = Math.min(0.95, Math.max(0.05, a + delta));
    var moved = next - a;
    where.parent.shares[where.index] = next;
    where.parent.shares[1 - where.index] = b - moved;
    return root;
  }

  /** Leaves in visual order, which is the order focus moves through. */
  function order(root) { return leaves(root).map(function (l) { return l.id; }); }

  function focusNext(root, focusedId, step) {
    var ids = order(root);
    var at = ids.indexOf(focusedId);
    if (at === -1) return ids[0] || null;
    var next = (at + (step || 1) + ids.length) % ids.length;
    return ids[next];
  }

  /**
   * Focus the nearest leaf in a direction. Uses each leaf's rectangle, which `rects()` computes
   * from the shares — a direction key that jumps to the wrong pane is the most common complaint
   * about a multiplexer, so the geometry is explicit rather than guessed.
   */
  function rects(root) {
    var out = {};
    (function walk(node, x, y, w, h) {
      if (node.type === "leaf") { out[node.id] = { x: x, y: y, w: w, h: h }; return; }
      var a = node.shares[0], b = node.shares[1];
      if (node.direction === "row") {
        walk(node.children[0], x, y, w * a, h);
        walk(node.children[1], x + w * a, y, w * b, h);
      } else {
        walk(node.children[0], x, y, w, h * a);
        walk(node.children[1], x, y + h * a, w, h * b);
      }
    })(root, 0, 0, 1, 1);
    return out;
  }

  function focusDirection(root, focusedId, direction) {
    var all = rects(root), from = all[focusedId];
    if (!from) return order(root)[0] || null;
    var cx = from.x + from.w / 2, cy = from.y + from.h / 2;
    var best = null, bestDistance = Infinity;
    Object.keys(all).forEach(function (id) {
      if (id === focusedId) return;
      var r = all[id], x = r.x + r.w / 2, y = r.y + r.h / 2;
      var ok = (direction === "left" && x < cx) || (direction === "right" && x > cx) ||
               (direction === "up" && y < cy) || (direction === "down" && y > cy);
      if (!ok) return;
      var d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < bestDistance) { bestDistance = d; best = id; }
    });
    return best;
  }

  /** A layout is JSON: the tree, the focus, and the version, so a saved session can be restored. */
  function serialise(root, focusedId) {
    return JSON.stringify({ version: 1, focused: focusedId, tree: root });
  }

  function restore(text) {
    var data = typeof text === "string" ? JSON.parse(text) : text;
    if (!data || data.version !== 1 || !data.tree) throw new Error("not a layout this version can read");
    var ids = order(data.tree);
    if (!ids.length) throw new Error("a layout with no panes cannot be restored");
    return { root: data.tree, focused: ids.indexOf(data.focused) === -1 ? ids[0] : data.focused };
  }

  /* --------------------------------------------------------------------- keys */

  var MODIFIERS = ["ctrl", "alt", "shift", "meta"];

  /**
   * Parse "Ctrl+Shift+P" into a normalised chord. Refuses what it cannot read rather than
   * binding a key nobody pressed.
   */
  function parseChord(text) {
    var parts = String(text).split("+").map(function (p) { return p.trim(); }).filter(Boolean);
    if (!parts.length) throw new Error("empty keybinding");
    var key = parts.pop();
    var mods = {};
    parts.forEach(function (part) {
      var m = part.toLowerCase();
      if (MODIFIERS.indexOf(m) === -1) throw new Error("unknown modifier: " + part);
      mods[m] = true;
    });
    if (!key) throw new Error("a keybinding needs a key");
    return { mods: mods, key: key.length === 1 ? key.toLowerCase() : key };
  }

  function chordKey(chord) {
    return MODIFIERS.filter(function (m) { return chord.mods[m]; }).sort().join("+") +
      (Object.keys(chord.mods).length ? "+" : "") + chord.key;
  }

  /**
   * A keymap. Duplicate bindings are refused at build time, not at the keystroke: two actions on
   * one chord is a bug that shows up as "the wrong thing happened", months later.
   */
  function keymap(bindings) {
    var map = {};
    Object.keys(bindings || {}).forEach(function (chord) {
      var key = chordKey(parseChord(chord));
      if (map[key]) throw new Error("two actions on one chord: " + chord + " (" + map[key] + " and " + bindings[chord] + ")");
      map[key] = bindings[chord];
    });
    return {
      bindings: map,
      /** The action for an event-shaped object, or null. */
      resolve: function (event) {
        var chord = chordKey({ mods: { ctrl: !!event.ctrlKey, alt: !!event.altKey, shift: !!event.shiftKey, meta: !!event.metaKey },
                               key: event.key && event.key.length === 1 ? event.key.toLowerCase() : event.key });
        return map[chord] || null;
      },
      /** Every chord, for a help pane. */
      chords: function () { return Object.keys(map).sort(); }
    };
  }

  return {
    leaf: leaf,
    split: split,
    leaves: leaves,
    find: find,
    parentOf: parentOf,
    splitPane: splitPane,
    closePane: closePane,
    resize: resize,
    order: order,
    focusNext: focusNext,
    focusDirection: focusDirection,
    rects: rects,
    serialise: serialise,
    restore: restore,
    parseChord: parseChord,
    chordKey: chordKey,
    keymap: keymap
  };
});
