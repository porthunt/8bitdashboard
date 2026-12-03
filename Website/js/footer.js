/**
 * Footer Auto-Hide Module
 *
 * Keeps the chrome pinned to the bottom of the screen out of the way until the
 * user asks for it. With the setting on, the artist credit and the site links
 * drop out of sight and a small dot sits at the bottom centre; hovering,
 * tapping or focusing the dot brings them back up.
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

let footer_hide_timer = null;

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
