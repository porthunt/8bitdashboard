/**
 * Footer Auto-Hide Module
 *
 * Keeps the chrome pinned to the bottom of the screen out of the way until the
 * user asks for it. With the setting on, the artist credit and the site links
 * drop out of sight and a small dot sits at the bottom centre. Moving the
 * pointer anywhere along the bottom edge of the screen brings them back up -
 * so the links are already under the cursor wherever it came down - as does
 * tapping or focusing the dot.
 *
 * All the drawing lives in main.css behind two body classes, so this file only
 * decides when to flip them:
 *   body.footer-autohide  - the setting is on
 *   body.footer-revealed  - the footer is currently up
 */

// Every piece of chrome pinned to the bottom of the screen. Add an id here and
// to the matching selector list in main.css and auto-hide covers it too.
const FOOTER_PART_IDS = ["author", "utility-nav"];

// Long enough to cross the gap from the centre dot to the links in the corner
// without the footer snapping shut under the cursor on the way
const FOOTER_HIDE_DELAY = 400;

// How far up from the bottom edge counts as "at the footer". Covers the credit
// and the links (bottom: 1em at 1.5em text) and the mobile nav bar with some
// slack, while staying clear of the dashboard sitting above them.
// In rem rather than px, because everything it has to cover grows with the Page
// Size setting - see applyPageScale() in main.js. 5rem is the 80px this was.
const FOOTER_HOTZONE_REM = 5;

// The rem above resolved to px. Cached, because the hotzone is tested on every
// pointer move and getComputedStyle there would cost a style resolution each
// time; applyPageScale() calls refreshFooterHotzone() when the size changes.
let footer_hotzone_px = FOOTER_HOTZONE_REM * 16;

let footer_hide_timer = null;

// Where the pointer was the last time it moved. The hotzone acts on the
// crossings only, so an ordinary mouse move costs one comparison.
let footer_pointer_inside = false;

/**
 * The dot plus every footer part that currently exists in the DOM
 * @returns {Element[]}
 */
function getFooterGroup() {
  const group = FOOTER_PART_IDS.map((id) => document.getElementById(id));
  group.push(document.getElementById("footer-dot"));
  return group.filter(Boolean);
}

/**
 * Whether the setting is on. With it off the footer is simply always up, and
 * none of the triggers below should be doing anything.
 * @returns {boolean}
 */
function footerAutoHideActive() {
  return document.body.classList.contains("footer-autohide");
}

/**
 * Whether a pointer at this height is near enough to the bottom edge to count
 * as asking for the footer
 * @param {number} clientY
 * @returns {boolean}
 */
function pointerInFooterHotzone(clientY) {
  return clientY >= window.innerHeight - footer_hotzone_px;
}

/**
 * Recomputes the hotzone against the current root font size. Called by
 * applyPageScale() in main.js, so a size previewed on the slider takes effect
 * without waiting for a reload.
 */
function refreshFooterHotzone() {
  const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
  footer_hotzone_px = FOOTER_HOTZONE_REM * (root || 16);
}

/**
 * Brings the footer up and cancels any hide that was queued
 */
function revealFooter() {
  if (!footerAutoHideActive()) return;
  if (footer_hide_timer !== null) {
    clearTimeout(footer_hide_timer);
    footer_hide_timer = null;
  }
  document.body.classList.add("footer-revealed");

  const dot = document.getElementById("footer-dot");
  if (dot) dot.setAttribute("aria-expanded", "true");
}

/**
 * Puts the footer away immediately
 */
function hideFooter() {
  if (footer_hide_timer !== null) {
    clearTimeout(footer_hide_timer);
    footer_hide_timer = null;
  }
  document.body.classList.remove("footer-revealed");

  const dot = document.getElementById("footer-dot");
  if (dot) dot.setAttribute("aria-expanded", "false");
}

/**
 * Puts the footer away after a grace period, so the pointer can travel between
 * the dot and the links without it closing in between
 */
function scheduleHideFooter() {
  if (!footerAutoHideActive()) return;
  if (footer_hide_timer !== null) clearTimeout(footer_hide_timer);
  footer_hide_timer = setTimeout(hideFooter, FOOTER_HIDE_DELAY);
}

/**
 * What a click or a tap on the dot does. On a touch screen there is no hover,
 * so the dot has to work as a toggle. Where there is a pointer the hover
 * handlers already own the closing, and toggling here would shut the footer
 * under a cursor that is still sitting on the dot.
 */
function onFooterDotClick() {
  if (!footerAutoHideActive()) return;

  const hoverCapable =
    window.matchMedia && window.matchMedia("(hover: hover)").matches;

  if (!hoverCapable && document.body.classList.contains("footer-revealed")) {
    hideFooter();
  } else {
    revealFooter();
  }
}

/**
 * Wires one element into the reveal/hide behaviour. Used for the dot and for
 * each footer part, so that a pointer resting on the links keeps them up.
 * @param {Element} el
 */
function attachFooterHoverTriggers(el) {
  el.addEventListener("pointerenter", (e) => {
    // A tap fires pointerenter as well as click; letting both through would
    // reveal here and then immediately toggle back shut
    if (e.pointerType === "touch") return;
    revealFooter();
  });
  el.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "touch") return;
    scheduleHideFooter();
  });
}

/**
 * Creates the dot and wires up every trigger. Call once, before the settings
 * are applied, so that updateFooterAutoHide() has something to work with.
 */
function initFooterAutoHide() {
  if (document.getElementById("footer-dot")) return;

  const dot = document.createElement("button");
  dot.id = "footer-dot";
  dot.type = "button";
  dot.setAttribute("aria-label", "Show site links");
  dot.setAttribute("aria-expanded", "false");
  // A <button> is also what keeps touch-gestures.js from reading a tap on the
  // dot as the start of a swipe
  document.body.appendChild(dot);

  dot.addEventListener("click", onFooterDotClick);

  getFooterGroup().forEach(attachFooterHoverTriggers);

  // The whole bottom edge is the trigger, not just the dot: no element is drawn
  // for it, so nothing is in the way of a click on a bottom-positioned
  // dashboard widget or on the background
  document.addEventListener("pointermove", (e) => {
    if (!footerAutoHideActive()) return;
    // A tap fires pointermove too, and there the dot is the way in
    if (e.pointerType === "touch") return;
    // The footer sits under the modal; no reason to bring it up behind one
    if (typeof modal_active !== "undefined" && modal_active) return;

    const inside = pointerInFooterHotzone(e.clientY);
    if (inside) {
      // Either the pointer just came down into the strip, or a footer part's
      // pointerleave queued a hide while the pointer never left it. Escape is
      // the case this deliberately leaves alone: it clears the timer, so a
      // dismissed footer stays down until the pointer leaves and comes back.
      if (!footer_pointer_inside || footer_hide_timer !== null) revealFooter();
    } else if (footer_pointer_inside) {
      scheduleHideFooter();
    }
    footer_pointer_inside = inside;
  });

  // A pointer that leaves the window is not coming back to the links
  document.documentElement.addEventListener("pointerleave", () => {
    if (!footerAutoHideActive()) return;
    footer_pointer_inside = false;
    scheduleHideFooter();
  });

  // Keyboard: tabbing onto the dot brings the links up and into the tab order,
  // and tabbing off the last one puts them away again
  document.addEventListener("focusin", (e) => {
    const group = getFooterGroup();
    if (group.some((el) => el.contains(e.target))) revealFooter();
  });
  document.addEventListener("focusout", (e) => {
    const group = getFooterGroup();
    if (!group.some((el) => el.contains(e.target))) return;
    // relatedTarget is where focus is heading; staying inside the group is not
    // a reason to close
    if (e.relatedTarget && group.some((el) => el.contains(e.relatedTarget))) {
      return;
    }
    scheduleHideFooter();
  });

  // Dismisses a footer that was opened by tapping the dot
  document.addEventListener("pointerdown", (e) => {
    const group = getFooterGroup();
    if (group.some((el) => el.contains(e.target))) return;
    // A mouse click on the wallpaper down in the strip is not a dismissal: the
    // pointer is still in the hotzone, where hover owns the footer. Closing
    // here would leave it down with nothing to bring it back until the pointer
    // leaves and returns.
    if (e.pointerType !== "touch" && pointerInFooterHotzone(e.clientY)) return;
    hideFooter();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!document.body.classList.contains("footer-revealed")) return;
    hideFooter();
    if (document.activeElement === dot) dot.blur();
  });
}

/**
 * Applies the autohide_footer setting. Called from applyUserSettings(), which
 * covers first load, Save and Reset in one place.
 */
function updateFooterAutoHide() {
  const on = !!(user_settings && user_settings.autohide_footer);
  document.body.classList.toggle("footer-autohide", on);
  // Starting revealed would defeat the point, and a leftover reveal from
  // before the setting was turned on would too
  if (on) hideFooter();
}
