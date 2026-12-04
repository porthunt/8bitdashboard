/**
 * Bookmarks Module
 *
 * The sites you would rather click than remember a key for, under the rest of
 * the dashboard - the visible half of the keyboard shortcuts. Settings chooses
 * the shape: a grid of favicon tiles, or a list one bookmark per line, each
 * showing its icon, its name or both. A pencil at the end opens edit mode,
 * where every bookmark shows its own rename and remove marks, a + adds another
 * and a check puts the whole lot away again. Out of edit mode the row is the
 * links and nothing else.
 *
 * Edit mode is also where the order is set: a bookmark can be dragged into a
 * new place, or walked there with the arrow keys. Out of edit mode the arrows
 * still seek the wallpaper, which is what they have always done.
 *
 * The icon is requested straight from the site itself, at <origin>/favicon.ico,
 * so no third party is told which sites are on the dashboard. A site that
 * serves nothing there gets a pixel letter tile instead, and the verdict is
 * remembered on the record so a reload costs no second request.
 *
 * The list lives in user_settings.bookmarks, beside the shortcuts it
 * complements, which is what makes Reset clear it. Alignment and all the
 * drawing live in main.css behind #bookmarks-container - including both
 * shapes, which renderBookmarks() only has to name as classes on the row.
 */

// How long a site that served no favicon is left alone before trying again.
// Long enough that reloads are free, short enough that a site which later adds
// an icon is picked up without the user having to re-add it.
const BOOKMARK_ICON_RETRY_MS = 7 * 24 * 60 * 60 * 1000;

// How far a press has to travel before it counts as a drag rather than a
// click. Without a threshold a tap would never open a link again, because a
// finger and a mouse both move a pixel or two on the way back up.
const BOOKMARK_DRAG_THRESHOLD = 5;

// How close to the end of a scrolling list a drag has to get before the list
// follows it along, and how far it moves each frame.
const BOOKMARK_AUTOSCROLL_EDGE = 28;
const BOOKMARK_AUTOSCROLL_STEP = 8;

// Public suffixes written as two labels. Without these, deriveBookmarkTitle
// would read "bbc.co.uk" as "Co". Not a complete list - it does not have to be,
// because the name is editable and the fallback is still a sensible word.
const BOOKMARK_MULTI_LABEL_SUFFIXES = [
  "co.uk", "org.uk", "ac.uk", "com.au", "net.au", "co.nz", "co.jp",
  "com.br", "co.za", "com.mx", "co.in", "com.tr", "com.cn", "co.kr",
];

// Rename and remove, drawn rather than set as characters. A pencil or a cross
// taken from the font renders as a colour emoji in some browsers and sits off
// its own centre in others - the same trouble the + documented in main.css.
// crispEdges keeps them pixel-sharp beside the favicons.
const BOOKMARK_EDIT_ICON = `
  <svg viewBox="0 0 10 10" aria-hidden="true" focusable="false" shape-rendering="crispEdges">
    <path d="M6.6 0.8 L9.2 3.4 L3.8 8.8 L0.8 9.2 L1.2 6.2 Z" fill="currentColor"></path>
  </svg>
`;
const BOOKMARK_REMOVE_ICON = `
  <svg viewBox="0 0 10 10" aria-hidden="true" focusable="false" shape-rendering="crispEdges">
    <path d="M2 2 L8 8 M8 2 L2 8" stroke="currentColor" stroke-width="1.6"
          stroke-linecap="square" fill="none"></path>
  </svg>
`;
// Leaving edit mode. A tick from the font is a colour emoji in some browsers
// for the same reason the two above are drawn, so it is set on the same 10x10
// grid at the same stroke, to sit at one weight beside them.
const BOOKMARK_DONE_ICON = `
  <svg viewBox="0 0 10 10" aria-hidden="true" focusable="false" shape-rendering="crispEdges">
    <path d="M1.6 5.2 L4 7.6 L8.4 2.6" stroke="currentColor" stroke-width="1.6"
          stroke-linecap="square" fill="none"></path>
  </svg>
`;

// Which bookmark the panel is editing. null means it is adding a new one.
let editing_bookmark_id = null;

// Whether the row is in edit mode: the marks on every tile at once, the + and
// the check in the trailing slot. Transient on purpose - it is a thing you are
// doing, not a thing you have set, so it stays out of user_settings and a
// reload comes back out of it. Not editing_bookmark_id above, which is which
// bookmark the panel has open and nothing to do with the row.
let bookmarks_edit_mode = false;

// The drag in progress, or null when there is none. Kept here rather than on
// the tile, because renderBookmarks() replaces the row's contents wholesale
// and would carry anything stored there off with them. See
// onBookmarkPointerDown for what it holds.
let bookmark_drag = null;

// Whether the click now arriving is the one the browser fires at the end of a
// drag. A tile is a real link, so without swallowing that click, reordering a
// bookmark would also open it. Cleared on every pointerdown, which is what
// stops it outliving a drag that no click ever followed.
let bookmark_drag_clicked = false;

// The frame the autoscroll is waiting on while a list is dragged past its own
// end, or 0. A frame loop rather than the move events, because a finger held
// against the bottom of a full list produces no more of them and is exactly
// when the list most needs to keep coming.
let bookmark_scroll_frame = 0;

/**
 * Initializes the bookmark row. Called once from main().
 */
function initBookmarks() {
  const container = document.getElementById("bookmarks-container");
  const row = document.getElementById("bookmarks-row");
  const form = document.getElementById("bookmarks-panel");
  if (!container || !row || !form) return;

  renderBookmarks();
  updateBookmarksVisibility();

  // Delegated: the row's contents are rebuilt on every change, but the row
  // element itself is never replaced, so one listener covers every tile.
  row.addEventListener("click", (e) => {
    // The tail of a drag, not a click on anything. preventDefault as well as
    // the return: with the pointer captured on the row this click can be
    // reported against the row itself, but it is still a press that began on
    // a link.
    if (bookmark_drag_clicked) {
      bookmark_drag_clicked = false;
      e.preventDefault();
      return;
    }

    const action = e.target.closest("[data-act]");
    if (action) {
      // The buttons sit beside the link, not inside it, but a stray click on
      // the gap between them should not navigate either
      e.preventDefault();
      const tile = action.closest(".bookmark");
      if (!tile) return;
      if (action.dataset.act === "edit") {
        openBookmarkPanel(tile.dataset.id);
      } else {
        removeBookmark(tile.dataset.id);
      }
      return;
    }
    // The trailing buttons deliberately carry no data-act: the branch above
    // returns on anything without a .bookmark around it, which would swallow
    // them in silence.
    if (e.target.closest("#bookmarks-edit")) {
      setBookmarkEditMode(true);
      return;
    }
    if (e.target.closest("#bookmarks-done")) {
      setBookmarkEditMode(false);
      return;
    }
    if (e.target.closest("#bookmarks-add")) {
      // A second click on + puts the panel away again
      if (isBookmarkPanelOpen() && editing_bookmark_id === null) {
        closeBookmarkPanel();
      } else {
        openBookmarkPanel(null);
      }
    }
  });

  // Reordering, delegated for the same reason the click above is: the row
  // element outlives every redraw, and its contents do not. The pointer is
  // captured on the row too, so a move that leaves the block still arrives.
  row.addEventListener("pointerdown", onBookmarkPointerDown);
  row.addEventListener("pointermove", onBookmarkPointerMove);
  row.addEventListener("pointerup", onBookmarkPointerUp);
  row.addEventListener("pointercancel", cancelBookmarkDrag);

  // A link drags to another window by itself, and so does the image inside it.
  // Either one takes the gesture over and leaves the pointer stream dead
  // halfway through a reorder. Only in edit mode: the rest of the time,
  // dragging a bookmark out to another window is a thing people do on purpose,
  // and a draggable="false" on the tile would have taken it away for good.
  row.addEventListener("dragstart", (e) => {
    if (bookmarks_edit_mode) e.preventDefault();
  });

  // On the row, not the document, and that is the whole trick: main.js binds
  // the arrow keys to the wallpaper on the document, and an event stopped here
  // on its way up never reaches it. Nothing over there has to know this
  // feature exists.
  row.addEventListener("keydown", onBookmarkRowKeyDown);

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submitBookmarkPanel();
  });

  const cancel = document.getElementById("bookmark-cancel");
  if (cancel) cancel.addEventListener("click", closeBookmarkPanel);

  // Preview the name the address would get, so an empty Name field is never a
  // mystery
  const urlInput = document.getElementById("bookmark-url");
  if (urlInput) {
    urlInput.addEventListener("input", () => {
      clearBookmarkError();
      updateBookmarkTitlePlaceholder();
    });
  }

  // Escape backs out one layer at a time: the panel first, then edit mode. The
  // modal guard is the one the rest of the app uses - without it a press meant
  // for the settings modal would quietly drop the row out of edit mode behind
  // it.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (typeof modal_active !== "undefined" && modal_active) return;
    // A drag in progress is the outermost layer of all, and backing out of it
    // must not also close the panel or edit mode behind it
    if (bookmark_drag) {
      cancelBookmarkDrag();
      return;
    }
    if (isBookmarkPanelOpen()) {
      closeBookmarkPanel();
      return;
    }
    if (bookmarks_edit_mode) setBookmarkEditMode(false);
  });

  // ...and so does a click anywhere else. Capture, not bubble, and that is
  // load-bearing: removing a bookmark redraws the row from the listener above,
  // which leaves e.target detached from the document by the time a bubbling
  // listener sees it. closest() would then find no container, and every remove
  // would read as a click outside - dropping the row out of edit mode on each
  // one. In the capture phase the target is still where the user clicked.
  // addEventListener, not window.onclick: the settings modal owns that.
  document.addEventListener(
    "click",
    (e) => {
      // The click at the end of a drag, seen here first because capture runs
      // before the row's own listener clears the flag. By now the row has been
      // redrawn, so the tile the press landed on is detached and closest()
      // finds no container - which would read a drop onto a bookmark as a
      // click on the wallpaper and drop the row out of edit mode on every
      // single reorder.
      if (bookmark_drag_clicked) {
        // Cleared here only when the row's own listener cannot do it, which is
        // when the click landed outside the row altogether. Clearing it
        // unconditionally would be worse: capture runs first, so the row would
        // then never see the flag and the link under the drop would open.
        if (!e.target.closest("#bookmarks-row")) bookmark_drag_clicked = false;
        return;
      }
      if (e.target.closest("#bookmarks-container")) return;
      if (isBookmarkPanelOpen()) closeBookmarkPanel();
      if (bookmarks_edit_mode) setBookmarkEditMode(false);
    },
    true
  );
}

/**
 * The saved bookmarks, always as a usable array
 * @returns {Array} The list, or [] for a save from before 2.6, a share URL or
 *   hand-edited storage
 */
function getBookmarks() {
  if (!user_settings || !Array.isArray(user_settings.bookmarks)) return [];
  return user_settings.bookmarks.filter((b) => b && b.id && b.url);
}

/**
 * How many tiles wide and deep the block is. The one reader: a hand-edited
 * save, a share URL or a save written before the grid setting existed all come
 * through here and get the default rather than a collapsed row.
 * @returns {{columns: number, rows: number}}
 */
function getBookmarkGrid() {
  const clamp = (value, max, fallback) => {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n) || n < 1) return fallback;
    return Math.min(n, max);
  };
  return {
    columns: clamp(
      user_settings && user_settings.bookmark_columns,
      max_bookmark_columns,
      default_bookmark_columns
    ),
    rows: clamp(
      user_settings && user_settings.bookmark_rows,
      max_bookmark_rows,
      default_bookmark_rows
    ),
  };
}

/**
 * Which shape the block takes. Validated rather than trusted: a hand-edited
 * save, a share URL or a save written before the setting existed must land on
 * the grid, not on a row with no rules at all.
 * @returns {string} "grid" or "list"
 */
function getBookmarkLayout() {
  const requested = user_settings && user_settings.bookmark_layout;
  return bookmark_layouts.includes(requested)
    ? requested
    : default_bookmark_layout;
}

/**
 * What each bookmark shows of itself. Validated for the same reason.
 * @returns {string} "both", "icon" or "name"
 */
function getBookmarkDisplay() {
  const requested = user_settings && user_settings.bookmark_display;
  return bookmark_display_options.some((d) => d.id === requested)
    ? requested
    : default_bookmark_display;
}

/**
 * Whether the pencil that opens edit mode waits for the pointer. Validated
 * like the two above.
 * @returns {string} "hover" or "always"
 */
function getBookmarkAddVisibility() {
  const requested = user_settings && user_settings.bookmark_add_visibility;
  return bookmark_add_options.some((o) => o.id === requested)
    ? requested
    : default_bookmark_add_visibility;
}

/**
 * How many bookmarks the list holds. The grid's cap is columns x rows instead.
 * @returns {number}
 */
function getBookmarkListLength() {
  const n = Math.round(Number(user_settings && user_settings.bookmark_list_length));
  if (!Number.isFinite(n) || n < 1) return default_bookmark_list_length;
  return Math.min(n, max_bookmark_list_length);
}

/**
 * How many bookmarks fit in the block as it is set. The one place the two
 * shapes differ on capacity, which is why nothing else has to ask the layout:
 * this is what hides the + tile, refuses an add and drives the trim.
 * @returns {number}
 */
function maxBookmarks() {
  if (getBookmarkLayout() === "list") return getBookmarkListLength();
  const grid = getBookmarkGrid();
  return grid.columns * grid.rows;
}

/**
 * Cuts the list down to what the chosen shape holds. Called when Settings is
 * saved and nowhere else - drawing the row must never delete anything.
 * @returns {number} How many bookmarks were dropped
 */
function trimBookmarksToCapacity() {
  const list = getBookmarks();
  const fits = maxBookmarks();
  if (list.length <= fits) return 0;

  const dropped = list.length - fits;
  setBookmarks(list.slice(0, fits));
  return dropped;
}

/**
 * Stores a list, saves it and redraws the row
 * @param {Array} list - The new list of bookmarks
 */
function setBookmarks(list) {
  if (!user_settings) return;
  user_settings.bookmarks = list;
  saveUserSettings();
  renderBookmarks();
}

/**
 * An id for a new bookmark. Built from [a-z0-9] only, so it is safe to write
 * straight into a data attribute.
 * @returns {string}
 */
function newBookmarkId() {
  return (
    "bm" +
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 5)
  );
}

/**
 * Turns whatever was typed into an address the dashboard will link to
 * @param {string} raw - The contents of the address field
 * @returns {{ok: boolean, url?: string, error?: string}}
 */
function normalizeBookmarkUrl(raw) {
  const trimmed = (raw || "").trim();
  if (!trimmed) return { ok: false, error: "Enter a web address." };

  // Look for a scheme explicitly rather than for "://". "javascript:alert(1)"
  // contains no slashes, so prefixing it blindly with https:// would bury it
  // in a URL that only fails to parse by accident - this rejects it outright.
  // A colon followed by digits is a port, not a scheme: this dashboard is often
  // self-hosted, and "localhost:3000" has to stay typeable.
  const scheme = trimmed.match(/^([a-z][a-z0-9+.-]*):(\d+)?/i);
  const explicit_scheme = !!(scheme && !scheme[2]);
  let candidate = trimmed;
  if (explicit_scheme) {
    const protocol = scheme[1].toLowerCase();
    if (protocol !== "http" && protocol !== "https") {
      return { ok: false, error: "Only http and https addresses work here." };
    }
  } else {
    candidate = "https://" + trimmed;
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch (e) {
    return { ok: false, error: "That doesn't look like a web address." };
  }

  // Again after parsing, in case a scheme was smuggled past the test above
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Only http and https addresses work here." };
  }

  // Catches a "githb" typo that would otherwise leave a permanently dead tile,
  // without getting in the way of a self-hosted dashboard: a scheme or a port
  // typed out in full means the single-word host was meant, and "localhost" and
  // IPv6 literals are always allowed.
  const host = parsed.hostname;
  const reachable =
    explicit_scheme ||
    parsed.port !== "" ||
    host.includes(".") ||
    host.startsWith("[") ||
    host === "localhost";
  if (!reachable) {
    return { ok: false, error: "That doesn't look like a web address." };
  }

  return { ok: true, url: parsed.href };
}

/**
 * A name for an address, for when the user does not type one
 * @param {string} url - An absolute http(s) URL
 * @returns {string} e.g. "Github", "Ycombinator", "Bbc"
 */
function deriveBookmarkTitle(url) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch (e) {
    return "";
  }
  if (host.startsWith("www.")) host = host.slice(4);

  // An address has no name to take
  if (/^[\d.]+$/.test(host) || host.startsWith("[")) return host;

  const labels = host.split(".");
  if (labels.length > 1) {
    const suffix = BOOKMARK_MULTI_LABEL_SUFFIXES.includes(
      labels.slice(-2).join(".")
    )
      ? 2
      : 1;
    labels.splice(-suffix, suffix);
  }
  const name = labels[labels.length - 1] || host;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Where a site keeps its own icon
 * @param {string} url - An absolute http(s) URL
 * @returns {string}
 */
function faviconUrlFor(url) {
  try {
    return new URL(url).origin + "/favicon.ico";
  } catch (e) {
    return "";
  }
}

/**
 * Whether to ask a site for its icon, or go straight to the letter tile
 * @param {Object} bookmark
 * @returns {boolean}
 */
function shouldTryBookmarkIcon(bookmark) {
  if (!bookmark.icon_failed_at) return true;
  return Date.now() - bookmark.icon_failed_at > BOOKMARK_ICON_RETRY_MS;
}

/**
 * Draws the whole block: every bookmark, then whichever of the pencil, the +
 * and the check the row is owed
 */
function renderBookmarks() {
  const row = document.getElementById("bookmarks-row");
  if (!row) return;

  // A redraw replaces every tile, including one a pointer is still holding, so
  // a live drag is let go of here rather than at each caller - the paths that
  // cannot see one at all are covered too, from a capacity trim to a settings
  // import. Torn down and not cancelled: this is already the redraw that puts
  // the saved order back, and cancelBookmarkDrag() would ask for a second one.
  if (bookmark_drag) finishBookmarkDrag(bookmark_drag.pointer_id);

  // The column count is a custom property main.css turns into the row's exact
  // width; set here rather than once at boot, so a change takes effect with
  // the same call that redraws the tiles
  row.style.setProperty("--bookmark-columns", getBookmarkGrid().columns);

  // The two choices from Settings, named on the row for main.css to shape.
  // toggle() with a second argument in both directions, never add(): the row
  // element survives every redraw, so a stale class would otherwise stay on it.
  const layout = getBookmarkLayout();
  row.classList.toggle("layout-list", layout === "list");
  row.classList.toggle("layout-grid", layout !== "list");
  const display = getBookmarkDisplay();
  bookmark_display_options.forEach((option) => {
    row.classList.toggle("display-" + option.id, option.id === display);
  });

  const list = getBookmarks();

  // Edit mode cannot outlive the last bookmark: with nothing left to edit the
  // row's one control is the + that starts the list again. Normalised here
  // rather than in removeBookmark(), so a hand-edited save and a capacity trim
  // are covered by the same line.
  if (!list.length) bookmarks_edit_mode = false;
  row.classList.toggle("editing", bookmarks_edit_mode);

  // Whether the pencil waits for the pointer, named on the container rather
  // than the row: what reveals it is the whole block being hovered, panel
  // included. With nothing saved there is no pencil to wait for - the + stands
  // there instead, and it stays put however Settings is set, because it is the
  // only thing here then and the only way the feature is found at all.
  const container = document.getElementById("bookmarks-container");
  if (container) {
    container.classList.toggle(
      "add-on-hover",
      getBookmarkAddVisibility() === "hover" && list.length > 0
    );
  }

  let html = list.map(buildBookmarkTile).join("");
  html += buildBookmarkTools(list.length);
  // A list long enough to scroll would jump back to the top on every rename or
  // remove, because the row's contents are replaced wholesale
  const scrolled = row.scrollTop;
  row.innerHTML = html;
  row.scrollTop = scrolled;
}

/**
 * The trailing slot: the way into edit mode, or - once in it - the way to add
 * one more and the way back out.
 *
 * One wrapper rather than two loose buttons. The grid is a wrapping flex row
 * given the width of exactly so many tiles, so a + and a check standing on
 * their own could be split across two lines of it; inside a wrapper they are
 * one flex item and cannot be. It also leaves the nine #showcase.pos-* rules
 * and the list's align-self one class to name instead of three ids.
 * @param {number} count - How many bookmarks are on screen
 * @returns {string} HTML string
 */
function buildBookmarkTools(count) {
  const add = `
    <button type="button" id="bookmarks-add" class="bookmark-tile plus-glyph"
            aria-label="Add a bookmark" title="Add a bookmark">+</button>
  `;

  // Nothing saved yet: nothing to edit, and the + is the only way in
  if (!count) return `<div class="bookmark-tools">${add}</div>`;

  // The pencil and the check are one control drawn in two places, so they are
  // named the same and tell their state with aria-pressed - a screen reader
  // then reports the switch rather than a new button each time. aria-label wins
  // over title, which leaves the tooltip free to say the shorter thing.
  if (!bookmarks_edit_mode) {
    return `
      <div class="bookmark-tools">
        <button type="button" id="bookmarks-edit" class="bookmark-tile"
                aria-label="Edit bookmarks" aria-pressed="false"
                title="Edit bookmarks">${BOOKMARK_EDIT_ICON}</button>
      </div>
    `;
  }

  // The + goes once the list is full; the way out never does
  return `
    <div class="bookmark-tools">
      ${count < maxBookmarks() ? add : ""}
      <button type="button" id="bookmarks-done" class="bookmark-tile"
              aria-label="Edit bookmarks" aria-pressed="true"
              title="Done">${BOOKMARK_DONE_ICON}</button>
    </div>
  `;
}

/**
 * Turns edit mode on or off and redraws
 * @param {boolean} on
 */
function setBookmarkEditMode(on) {
  if (bookmarks_edit_mode === on) return;
  const row = document.getElementById("bookmarks-row");
  // Asked before the redraw, which is what destroys the button that was
  // pressed. Only when the row already held focus: leaving edit mode by
  // clicking the background must not drag focus back here from wherever the
  // user has just put it.
  const had_focus = !!row && row.contains(document.activeElement);
  bookmarks_edit_mode = on;
  // Leaving takes the panel with it: everything that opens the panel has just
  // left the row
  if (!on) closeBookmarkPanel();
  renderBookmarks();
  if (had_focus) focusBookmarkTools();
}

/**
 * Puts focus on whichever button is standing in the trailing slot. The row's
 * contents are replaced wholesale on every redraw, so the button that was just
 * pressed is gone and focus would otherwise fall back to the document.
 */
function focusBookmarkTools() {
  const button =
    document.getElementById("bookmarks-done") ||
    document.getElementById("bookmarks-edit") ||
    document.getElementById("bookmarks-add");
  if (button) button.focus();
}

/* --- Reordering -------------------------------------------------------------
In edit mode a bookmark can be dragged into a new place, and the arrow keys
walk it there for anyone not using a pointer. Both ends write through the one
place the order is kept: the order of user_settings.bookmarks, which is what
renderBookmarks() draws.

Pointer events rather than HTML5 drag-and-drop. A browser would hand us a drag
image and a drop target for free, but a phone fires no dragstart at all, and
this dashboard is read on one as often as not. What it costs is the threshold
below - a press has to travel before it counts as a drag, or a tap would never
open a link again.

The tile being dragged never leaves the flow. Pulling it out and leaving a
placeholder is the usual trick, and it is wrong for both of these layouts: a
list is width: max-content, so taking the longest name out of the flow collapses
the whole block under the finger holding it, and a hole in a wrapping grid
reflows every tile after it. Kept in place it takes exactly the room it always
took, and a transform paints it under the pointer without taking any room at
all.
 */

/**
 * Arms a reorder. Nothing is dragging yet: a press on a tile stays a click
 * until it has travelled BOOKMARK_DRAG_THRESHOLD, which is what keeps a tap on
 * a link and a press on a rename mark working exactly as they did.
 * @param {PointerEvent} e
 */
function onBookmarkPointerDown(e) {
  // First and unconditionally. A drag whose click never arrives - a touch drop
  // usually fires none at all - would otherwise leave the flag standing and
  // swallow somebody's next real click.
  bookmark_drag_clicked = false;

  if (!bookmarks_edit_mode) return;
  // One drag at a time, and only from the first finger down
  if (bookmark_drag || !e.isPrimary) return;
  // Right and middle belong to the browser: its own menu, and open in a new tab
  if (e.pointerType === "mouse" && e.button !== 0) return;
  // The rename and remove marks are buttons, not handles
  if (e.target.closest("[data-act]")) return;

  const row = document.getElementById("bookmarks-row");
  const tile = e.target.closest(".bookmark");
  if (!row || !tile) return;
  // One bookmark has nowhere to go
  if (getBookmarks().length < 2) return;

  const box = tile.getBoundingClientRect();
  bookmark_drag = {
    pointer_id: e.pointerId,
    tile: tile,
    id: tile.dataset.id,
    // Where inside the tile it was taken hold of, so it stays under the point
    // that picked it up instead of jumping to its own centre
    grab_x: e.clientX - box.left,
    grab_y: e.clientY - box.top,
    start_x: e.clientX,
    start_y: e.clientY,
    x: e.clientX,
    y: e.clientY,
    dx: 0,
    dy: 0,
    moved: false,
  };

  // Captured on the row rather than on the tile, and that is load-bearing. A
  // live drag re-inserts the tile on every move, and moving a node is a
  // removal followed by an insertion - which releases a capture held on it,
  // halfway through the gesture and for no reason the user can see. The row is
  // never moved and never replaced.
  row.setPointerCapture(e.pointerId);

  // Still no preventDefault: a press that never passes the threshold has to
  // stay an ordinary click on an ordinary link.
}

/**
 * Follows the press. Once it is past the threshold it is a drag, and from then
 * on every move drops the tile into whichever slot the pointer is nearest.
 * @param {PointerEvent} e
 */
function onBookmarkPointerMove(e) {
  if (!bookmark_drag || e.pointerId !== bookmark_drag.pointer_id) return;
  bookmark_drag.x = e.clientX;
  bookmark_drag.y = e.clientY;

  if (!bookmark_drag.moved) {
    const travelled = Math.hypot(
      e.clientX - bookmark_drag.start_x,
      e.clientY - bookmark_drag.start_y
    );
    if (travelled < BOOKMARK_DRAG_THRESHOLD) return;
    startBookmarkDrag();
  }

  updateBookmarkDrag();
}

/**
 * The moment a press becomes a drag.
 */
function startBookmarkDrag() {
  const row = document.getElementById("bookmarks-row");
  bookmark_drag.moved = true;
  bookmark_drag.tile.classList.add("dragging");
  // Named on the row as well, because what it switches off is the hover and
  // the marks on every other tile the drag passes over on its way
  if (row) row.classList.add("reordering");
  if (!bookmark_scroll_frame) {
    bookmark_scroll_frame = requestAnimationFrame(stepBookmarkAutoscroll);
  }
}

/**
 * One frame of a drag: the tile is put in the slot it would land in, and then
 * nudged from wherever the flow has just put it.
 *
 * The order of those two is the whole trick. Moving the tile reflows the row,
 * so the nudge has to be measured afterwards - measured first, the tile would
 * be offset from the slot it has just left and would jump a full tile's width
 * every time it crossed one.
 */
function updateBookmarkDrag() {
  const row = document.getElementById("bookmarks-row");
  if (!row || !bookmark_drag) return;
  const drag = bookmark_drag;

  const reference = bookmarkDropTarget(drag.x, drag.y);
  // insertBefore(tile, tile) is a no-op by the DOM's own rules, so a drop back
  // where it started needs no special case here
  if (reference && reference !== drag.tile.nextElementSibling) {
    row.insertBefore(drag.tile, reference);
  }

  // getBoundingClientRect reports a tile with its transform already applied, so
  // the nudge still on it is taken back off to find where the flow has actually
  // put it
  const box = drag.tile.getBoundingClientRect();
  const home_x = box.left - drag.dx;
  const home_y = box.top - drag.dy;
  // A list is one line per bookmark and moves in one direction, so the tile
  // stays in its lane. Not only tidier: the list is an overflow box, and a
  // transform reaching out of it both clips the tile and counts towards the
  // scrollable area, which would hand a reorder a horizontal scrollbar.
  drag.dx = row.classList.contains("layout-list")
    ? 0
    : drag.x - drag.grab_x - home_x;
  drag.dy = drag.y - drag.grab_y - home_y;
  drag.tile.style.transform =
    "translate(" + drag.dx + "px, " + drag.dy + "px)";
}

/**
 * Where the dragged tile would land, as the node to put it in front of -
 * another tile, or the trailing .bookmark-tools when it belongs last.
 *
 * Nearest centre, then which side of that centre the pointer is on. Not the
 * usual midpoint-crossing, which needs a single axis to order tiles along and
 * a wrapping grid has none: an x-only test picks a tile on the wrong line the
 * moment the pointer moves down a row, and a y-only test cannot tell four
 * tiles on the same line apart. A nearest centre is two-dimensional already,
 * needs no count of how many columns the row really wrapped at, and collapses
 * to the right answer in a list, where every centre shares an x and the
 * distance is all y.
 *
 * Measuring across for the grid and down for the list is the one thing here
 * that knows the difference between them.
 * @param {number} x
 * @param {number} y
 * @returns {Element|null}
 */
function bookmarkDropTarget(x, y) {
  const row = document.getElementById("bookmarks-row");
  if (!row || !bookmark_drag) return null;

  const down_the_page = row.classList.contains("layout-list");
  let nearest = null;
  let nearest_distance = Infinity;
  let past_it = false;

  row.querySelectorAll(".bookmark").forEach((tile) => {
    // The dragged tile is no candidate: it is standing in the slot being
    // measured and would always be its own nearest neighbour. Leaving it out
    // is also what keeps the drop from flickering at a boundary - the nearest
    // other centre is half a tile and a gap away, which is hysteresis for free.
    if (tile === bookmark_drag.tile) return;
    const box = tile.getBoundingClientRect();
    const centre_x = box.left + box.width / 2;
    const centre_y = box.top + box.height / 2;
    // Left squared: only the comparison matters, and a square root per tile
    // per frame buys nothing
    const distance = (x - centre_x) ** 2 + (y - centre_y) ** 2;
    if (distance >= nearest_distance) return;
    nearest_distance = distance;
    nearest = tile;
    past_it = down_the_page ? y > centre_y : x > centre_x;
  });

  const tools = row.querySelector(".bookmark-tools");
  if (!nearest) return tools;
  // The last tile's next sibling is .bookmark-tools, which renderBookmarks()
  // always writes last - so "after the end" is "before the tools", and a tile
  // can never be dropped past the pencil, the + and the check.
  return (past_it ? nearest.nextElementSibling : nearest) || tools;
}

/**
 * Pulls a bounded list along while a tile is held against its top or bottom.
 * The list is capped at 18rem and holds up to twenty-five, so without this the
 * far end of a full one could not be reached by drag at all - which is also
 * what makes the touch-action in main.css survivable.
 */
function stepBookmarkAutoscroll() {
  bookmark_scroll_frame = 0;
  if (!bookmark_drag || !bookmark_drag.moved) return;

  const row = document.getElementById("bookmarks-row");
  if (!row) return;

  if (row.scrollHeight > row.clientHeight) {
    const box = row.getBoundingClientRect();
    let step = 0;
    if (bookmark_drag.y < box.top + BOOKMARK_AUTOSCROLL_EDGE) {
      step = -BOOKMARK_AUTOSCROLL_STEP;
    } else if (bookmark_drag.y > box.bottom - BOOKMARK_AUTOSCROLL_EDGE) {
      step = BOOKMARK_AUTOSCROLL_STEP;
    }
    if (step) {
      row.scrollTop += step;
      // The row has moved under a pointer that has not, so both the slot and
      // the nudge are out of date until this runs again
      updateBookmarkDrag();
    }
  }

  bookmark_scroll_frame = requestAnimationFrame(stepBookmarkAutoscroll);
}

/**
 * Ends the drag. One that moved something is saved; one that did not leaves no
 * trace at all.
 * @param {PointerEvent} e
 */
function onBookmarkPointerUp(e) {
  if (!bookmark_drag || e.pointerId !== bookmark_drag.pointer_id) return;

  const moved = bookmark_drag.moved;
  const id = bookmark_drag.id;
  const pointer_id = bookmark_drag.pointer_id;

  if (!moved) {
    // Never crossed the threshold, so this was a click all along and is about
    // to be dispatched to the link or the mark under it. Nothing to undo.
    finishBookmarkDrag(pointer_id);
    return;
  }

  // Set before the commit, and the commit redraws: by the time the click lands
  // the tile it began on is gone, and both the row's click listener and the
  // capture-phase one outside read the flag rather than the target.
  bookmark_drag_clicked = true;
  finishBookmarkDrag(pointer_id);
  commitBookmarkOrder(id);
}

/**
 * Puts a drag back where it started. Bound to pointercancel - a system
 * gesture, a pointer lost - and called from renderBookmarks() and from
 * Escape, so nothing can leave half a drag behind it.
 */
function cancelBookmarkDrag() {
  if (!bookmark_drag) return;
  const moved = bookmark_drag.moved;
  // Torn down before the redraw, so the renderBookmarks() below finds no drag
  // to cancel and the two do not call each other round in a circle
  finishBookmarkDrag(bookmark_drag.pointer_id);
  // The revert, and it is the whole of it: the row was a scratchpad for the
  // length of the drag and nothing was written, so user_settings still holds
  // the order the tiles started in. Redrawing from it is the undo.
  if (moved) renderBookmarks();
}

/**
 * The tidying every ending shares: the nudge and the classes off, the pointer
 * let go, the frame cancelled, the state forgotten.
 * @param {number} pointer_id
 */
function finishBookmarkDrag(pointer_id) {
  const row = document.getElementById("bookmarks-row");

  if (bookmark_drag) {
    bookmark_drag.tile.style.transform = "";
    bookmark_drag.tile.classList.remove("dragging");
  }
  if (row) {
    row.classList.remove("reordering");
    // Asked rather than assumed: a capture is released for us when the pointer
    // is lost instead of lifted, and releasing one twice throws
    if (row.hasPointerCapture && row.hasPointerCapture(pointer_id)) {
      row.releasePointerCapture(pointer_id);
    }
  }
  if (bookmark_scroll_frame) {
    cancelAnimationFrame(bookmark_scroll_frame);
    bookmark_scroll_frame = 0;
  }

  bookmark_drag = null;
}

/**
 * Writes the order the tiles are now in. Read back out of the DOM rather than
 * tracked as indices through the drag: the row is what the user has just
 * arranged, so it is what they are agreeing to, and a second copy of the order
 * kept alongside would differ the first time an edge case moved one and not
 * the other.
 * @param {string} id - The bookmark that was dragged, for the announcement
 */
function commitBookmarkOrder(id) {
  const row = document.getElementById("bookmarks-row");
  if (!row) return;

  const list = getBookmarks();
  const order = Array.from(
    row.querySelectorAll(".bookmark"),
    (tile) => tile.dataset.id
  );
  const by_id = new Map(list.map((bookmark) => [bookmark.id, bookmark]));
  const reordered = order
    .map((bookmark_id) => by_id.get(bookmark_id))
    .filter(Boolean);
  // Anything the row somehow did not show keeps its place rather than being
  // dropped. Reordering must never turn out to be a way to lose a bookmark.
  list.forEach((bookmark) => {
    if (!reordered.includes(bookmark)) reordered.push(bookmark);
  });

  // A drag that ends where it began is not a change, and should cost neither a
  // write to storage nor a redraw - which also leaves a scrolled list where it
  // was
  if (reordered.every((bookmark, i) => bookmark === list[i])) return;

  setBookmarks(reordered);
  announceBookmarkMove(id);
}

/**
 * Arrow keys reorder, but only in edit mode and only with a bookmark focused.
 * Anywhere else an arrow still seeks the wallpaper, which is what main.js has
 * always done with it.
 * @param {KeyboardEvent} e
 */
function onBookmarkRowKeyDown(e) {
  if (!bookmarks_edit_mode) return;
  // A modifier means the user is talking to the browser or the window manager,
  // not to the row
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

  const step = bookmarkKeyStep(e.key);
  if (step === null) return;
  // The pencil, the + and the check stand in the row but are not bookmarks, so
  // an arrow pressed on one of them falls through to the wallpaper as before
  const tile = e.target.closest(".bookmark");
  if (!tile) return;

  e.preventDefault();
  // main.js listens for the arrows on the document; this listener is on the
  // row, so stopping the event here is what keeps a press meant for a bookmark
  // from also changing the background behind it. Nothing over there has to
  // know this feature exists.
  e.stopPropagation();
  moveBookmark(tile.dataset.id, step);
}

/**
 * How far one arrow key moves a bookmark, in the shape the row is in. null
 * means the key is not ours. 0 means it is ours and does nothing - the arrows
 * a list has no use for are still swallowed, so that the wallpaper cannot
 * change out from under a reorder.
 * @param {string} key - A KeyboardEvent key
 * @returns {number|null}
 */
function bookmarkKeyStep(key) {
  if (getBookmarkLayout() === "list") {
    if (key === "ArrowUp") return -1;
    if (key === "ArrowDown") return 1;
    if (key === "ArrowLeft" || key === "ArrowRight") return 0;
    return null;
  }

  // A grid is read in two directions, so up and down are a whole line of it
  const columns = bookmarkRenderedColumns();
  if (key === "ArrowLeft") return -1;
  if (key === "ArrowRight") return 1;
  if (key === "ArrowUp") return -columns;
  if (key === "ArrowDown") return columns;
  return null;
}

/**
 * How many tiles the grid actually wrapped at - counted off the screen, not
 * taken from Settings.
 *
 * getBookmarkGrid().columns is what the user asked for, and the row is often
 * not that wide: main.css clamps it against the viewport, and the 700px
 * breakpoint shrinks the tiles again. Up and down would then move by a number
 * of places that matches nothing on screen, and exactly on the narrow displays
 * where it is hardest to see what happened.
 * @returns {number}
 */
function bookmarkRenderedColumns() {
  const row = document.getElementById("bookmarks-row");
  if (!row) return 1;
  const tiles = row.querySelectorAll(".bookmark");
  if (!tiles.length) return 1;

  const first_top = tiles[0].getBoundingClientRect().top;
  let columns = 0;
  tiles.forEach((tile) => {
    // Within a pixel, not equal: sub-pixel layout puts tiles on one line a
    // fraction of a pixel apart
    if (Math.abs(tile.getBoundingClientRect().top - first_top) < 1) columns++;
  });
  return Math.max(1, columns);
}

/**
 * Moves one bookmark along the list and saves. The keyboard's way in; a drag
 * writes through commitBookmarkOrder() instead.
 * @param {string} id
 * @param {number} step - How many places, signed. Clamped at both ends rather
 *   than wrapped: a bookmark at the end reappearing at the front is a surprise,
 *   and holding an arrow down should come to rest.
 */
function moveBookmark(id, step) {
  if (!step) return;
  const list = getBookmarks();
  if (list.length < 2) return;

  const from = list.findIndex((b) => b.id === id);
  if (from === -1) return;
  const to = Math.max(0, Math.min(list.length - 1, from + step));
  if (to === from) {
    // Said rather than left silent: a key that does nothing is otherwise
    // indistinguishable from a key that was not heard at all
    announceBookmarks(
      list[from].title + (step < 0 ? " is already first." : " is already last.")
    );
    return;
  }

  list.splice(to, 0, list.splice(from, 1)[0]);
  setBookmarks(list);
  // setBookmarks() redraws, and the redraw destroys the link that was pressed.
  // The focusBookmarkTools() problem again, with somewhere better to put it -
  // and it is what lets a reorder be repeated without tabbing back first.
  focusBookmark(id);
  announceBookmarkMove(id);
}

/**
 * Puts focus back on a bookmark after the redraw that replaced it. Focusing a
 * link inside a bounded list also scrolls the list to it, which is what a move
 * off the end of a scrolled one needs - and it happens after renderBookmarks()
 * has put the old scroll position back, so the two do not fight over it.
 * @param {string} id
 */
function focusBookmark(id) {
  const row = document.getElementById("bookmarks-row");
  if (!row) return;
  const link = row.querySelector(
    '.bookmark[data-id="' + id + '"] .bookmark-link'
  );
  if (link) link.focus();
}

/**
 * Says where a bookmark has landed.
 * @param {string} id
 */
function announceBookmarkMove(id) {
  const list = getBookmarks();
  const index = list.findIndex((b) => b.id === id);
  if (index === -1) return;
  announceBookmarks(
    list[index].title + " moved to " + (index + 1) + " of " + list.length + "."
  );
}

/**
 * Says something about the row out loud. A tile changing places is plain to
 * anyone watching it happen and silent to anyone who is not, which makes it
 * the one thing here worth saying.
 * @param {string} message
 */
function announceBookmarks(message) {
  const status = document.getElementById("bookmarks-status");
  if (!status) return;
  // Cleared first and filled on the next frame. A live region set to the text
  // it already holds is not read out again, and the message most likely to
  // repeat is "already first", from someone leaning on the key at the end.
  status.textContent = "";
  requestAnimationFrame(() => {
    status.textContent = message;
  });
}

/**
 * One bookmark, in whichever shape is set. Every value is escaped: a title is
 * whatever the user typed, and a URL is theirs too even after
 * normalizeBookmarkUrl() has vouched for it.
 * @param {Object} bookmark
 * @returns {string} HTML string
 */
function buildBookmarkTile(bookmark) {
  const title = escapeHtml(bookmark.title);
  const url = escapeHtml(bookmark.url);
  // A real href, so focus, middle-click, Ctrl-click and the browser's own
  // context menu all work. noreferrer keeps the dashboard's address off the
  // destination as well as cutting the opener loose.
  const target =
    user_settings && user_settings.open_bookmarks_new_tab ? "_blank" : "_self";

  // Showing icons only leaves the link with no text of its own, so it is named
  // outright rather than left to the title attribute, which a screen reader is
  // free to ignore. Harmless when the name is on screen as well.
  const display = getBookmarkDisplay();
  const icon = display === "name" ? "" : buildBookmarkIcon(bookmark);
  const name =
    display === "icon" ? "" : `<span class="bookmark-title">${title}</span>`;

  return `
    <div class="bookmark" data-id="${escapeHtml(bookmark.id)}">
      <a class="bookmark-link" href="${url}" target="${target}"
         rel="noopener noreferrer" title="${title}" aria-label="${title}">
        ${icon}
        ${name}
      </a>
      <div class="bookmark-actions">
        <button type="button" class="bookmark-action" data-act="edit"
                aria-label="Rename ${title}" title="Rename">
          ${BOOKMARK_EDIT_ICON}
        </button>
        <button type="button" class="bookmark-action" data-act="remove"
                aria-label="Remove ${title}" title="Remove">
          ${BOOKMARK_REMOVE_ICON}
        </button>
      </div>
    </div>
  `;
}

/**
 * The icon half of a tile: the site's own favicon, or the letter standing in
 * for one that has already failed
 * @param {Object} bookmark
 * @returns {string} HTML string
 */
function buildBookmarkIcon(bookmark) {
  if (!shouldTryBookmarkIcon(bookmark)) return buildBookmarkLetter(bookmark);
  return `
    <img class="bookmark-icon" src="${escapeHtml(faviconUrlFor(bookmark.url))}"
         alt="" loading="lazy" referrerpolicy="no-referrer"
         onload="bookmarkIconLoaded(this)" onerror="bookmarkIconFailed(this)">
  `;
}

/**
 * The fallback icon: the first letter of the name, drawn as a tile
 * @param {Object} bookmark
 * @returns {string} HTML string
 */
function buildBookmarkLetter(bookmark) {
  const letter = (bookmark.title || "?").trim().charAt(0).toUpperCase() || "?";
  return `<span class="bookmark-icon bookmark-letter">${escapeHtml(letter)}</span>`;
}

/**
 * onload for a tile icon. A handful of hosts answer the request with a 1x1 or
 * an empty image rather than a 404, which loads successfully and shows nothing.
 * @param {HTMLImageElement} img
 */
function bookmarkIconLoaded(img) {
  if (img.naturalWidth <= 1) {
    bookmarkIconFailed(img);
    return;
  }
  // A site that has started serving an icon again is worth remembering too
  const bookmark = bookmarkFromNode(img);
  if (bookmark && bookmark.icon_failed_at) {
    bookmark.icon_failed_at = 0;
    saveUserSettings();
  }
}

/**
 * onerror for a tile icon: remember the failure so the next page load does not
 * repeat the request, and swap this tile to its letter without disturbing the
 * tiles whose own icons are still in flight.
 * @param {HTMLImageElement} img
 */
function bookmarkIconFailed(img) {
  const bookmark = bookmarkFromNode(img);
  if (!bookmark) return;
  bookmark.icon_failed_at = Date.now();
  saveUserSettings();
  img.outerHTML = buildBookmarkLetter(bookmark);
}

/**
 * The record behind a node inside a tile
 * @param {Element} node
 * @returns {Object|null}
 */
function bookmarkFromNode(node) {
  const tile = node.closest(".bookmark");
  if (!tile) return null;
  return getBookmarks().find((b) => b.id === tile.dataset.id) || null;
}

/**
 * Whether the add/rename panel is on screen
 * @returns {boolean}
 */
function isBookmarkPanelOpen() {
  const panel = document.getElementById("bookmarks-panel");
  return !!panel && panel.style.display === "block";
}

/**
 * Opens the panel, to add a bookmark or to rename one
 * @param {string|null} id - The bookmark to edit, or null to add a new one
 */
function openBookmarkPanel(id) {
  const panel = document.getElementById("bookmarks-panel");
  const urlInput = document.getElementById("bookmark-url");
  const titleInput = document.getElementById("bookmark-title");
  if (!panel || !urlInput || !titleInput) return;

  const bookmark = id ? getBookmarks().find((b) => b.id === id) : null;
  editing_bookmark_id = bookmark ? bookmark.id : null;

  urlInput.value = bookmark ? bookmark.url : "";
  titleInput.value = bookmark ? bookmark.title : "";
  clearBookmarkError();
  updateBookmarkTitlePlaceholder();

  panel.style.display = "block";
  // Renaming is the common reason to reopen a saved tile, so start in the name
  (bookmark ? titleInput : urlInput).focus();
}

/**
 * Puts the panel away and forgets what it was editing
 */
function closeBookmarkPanel() {
  const panel = document.getElementById("bookmarks-panel");
  if (!panel) return;
  panel.style.display = "none";
  editing_bookmark_id = null;
  clearBookmarkError();
}

/**
 * Reads the panel, validates it and saves. Bound to the form's submit, so
 * Enter in either field lands here.
 */
function submitBookmarkPanel() {
  const urlInput = document.getElementById("bookmark-url");
  const titleInput = document.getElementById("bookmark-title");
  if (!urlInput || !titleInput) return;

  const result = normalizeBookmarkUrl(urlInput.value);
  if (!result.ok) {
    showBookmarkError(result.error);
    return;
  }

  const list = getBookmarks();
  const duplicate = list.find(
    (b) =>
      b.url.toLowerCase() === result.url.toLowerCase() &&
      b.id !== editing_bookmark_id
  );
  if (duplicate) {
    showBookmarkError("That one is already here.");
    flashBookmark(duplicate.id);
    return;
  }

  const title = (
    titleInput.value.trim() || deriveBookmarkTitle(result.url)
  ).slice(0, bookmark_title_max);

  if (editing_bookmark_id) {
    const existing = list.find((b) => b.id === editing_bookmark_id);
    if (!existing) {
      closeBookmarkPanel();
      return;
    }
    // A different address means a different icon, so the old verdict lapses
    if (existing.url !== result.url) existing.icon_failed_at = 0;
    existing.url = result.url;
    existing.title = title;
  } else {
    if (list.length >= maxBookmarks()) {
      showBookmarkError(
        "Full at " + maxBookmarks() + ". Settings can make room."
      );
      return;
    }
    list.push({
      id: newBookmarkId(),
      url: result.url,
      title: title,
      icon_failed_at: 0,
    });
    // The + that was just used is the empty row's, and saving the first
    // bookmark would otherwise replace it with the pencil - turning "add
    // another" into two clicks. Edit mode keeps the + where it is, with the
    // check beside it offering the way out.
    bookmarks_edit_mode = true;
  }

  setBookmarks(list);
  closeBookmarkPanel();
}

/**
 * Removes a bookmark. No confirmation: it is one tile, and putting it back is
 * two fields - a prompt here would be out of keeping with the rest of the app.
 * @param {string} id
 */
function removeBookmark(id) {
  const row = document.getElementById("bookmarks-row");
  // As in setBookmarkEditMode: asked before the redraw destroys the mark
  // holding focus, and only honoured if the row had it
  const had_focus = !!row && row.contains(document.activeElement);
  setBookmarks(getBookmarks().filter((b) => b.id !== id));
  if (editing_bookmark_id === id) closeBookmarkPanel();
  if (had_focus) focusBookmarkTools();
}

/**
 * Draws attention to a tile that is already there
 * @param {string} id
 */
function flashBookmark(id) {
  const row = document.getElementById("bookmarks-row");
  if (!row) return;
  const tile = row.querySelector('.bookmark[data-id="' + id + '"]');
  if (!tile) return;
  tile.classList.remove("bookmark-flash");
  // Reading offsetWidth restarts the animation when the same tile is flashed twice
  void tile.offsetWidth;
  tile.classList.add("bookmark-flash");
}

/**
 * Shows the name the address would get, so an empty Name field is never a
 * mystery
 */
function updateBookmarkTitlePlaceholder() {
  const urlInput = document.getElementById("bookmark-url");
  const titleInput = document.getElementById("bookmark-title");
  if (!urlInput || !titleInput) return;

  const result = normalizeBookmarkUrl(urlInput.value);
  const derived = result.ok ? deriveBookmarkTitle(result.url) : "";
  titleInput.placeholder = derived ? derived + " (optional)" : "Name (optional)";
}

/**
 * @param {string} message - Why the address was refused
 */
function showBookmarkError(message) {
  const error = document.getElementById("bookmark-error");
  if (!error) return;
  error.textContent = message;
  error.classList.remove("hidden");
}

/**
 * Clears the panel's error line
 */
function clearBookmarkError() {
  const error = document.getElementById("bookmark-error");
  if (!error) return;
  error.textContent = "";
  error.classList.add("hidden");
}

/**
 * Shows or hides the row, following the setting
 */
function updateBookmarksVisibility() {
  const container = document.getElementById("bookmarks-container");
  if (!container) return;

  if (!user_settings || user_settings.show_bookmarks === false) {
    container.style.display = "none";
    closeBookmarkPanel();
    // A row nobody can see is not a row anybody is editing. No redraw needed:
    // every path here runs renderBookmarks() first.
    bookmarks_edit_mode = false;
  } else {
    container.style.display = "flex";
  }
}
