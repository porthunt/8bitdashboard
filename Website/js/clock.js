//Fallback list of timezones for browsers without Intl.supportedValuesOf
const fallback_timezones = [
  "UTC",
  "Africa/Cairo",
  "Africa/Johannesburg",
  "Africa/Lagos",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Mexico_City",
  "America/New_York",
  "America/Sao_Paulo",
  "America/Toronto",
  "Asia/Dubai",
  "Asia/Hong_Kong",
  "Asia/Kolkata",
  "Asia/Seoul",
  "Asia/Shanghai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Melbourne",
  "Australia/Sydney",
  "Europe/Amsterdam",
  "Europe/Berlin",
  "Europe/Dublin",
  "Europe/Lisbon",
  "Europe/London",
  "Europe/Madrid",
  "Europe/Moscow",
  "Europe/Paris",
  "Europe/Rome",
  "Pacific/Auckland",
];

//Cache so we don't re-validate the timezone on every clock tick
let cached_timezone_input = null;
let cached_timezone_value = undefined;

//Returns every timezone the browser knows about, or a small fallback list
function getSupportedTimeZones() {
  if (typeof Intl.supportedValuesOf === "function") {
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch (e) {
      console.log(e);
    }
  }
  return fallback_timezones;
}

//Returns true if the browser can format a date in the given timezone
function isValidTimeZone(timezone) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch (e) {
    return false;
  }
}

//Clears the cached timezone, call this after the user changes the setting
function clearTimeZoneCache() {
  cached_timezone_input = null;
  cached_timezone_value = undefined;
}

//Gets the user's timezone, or undefined to let Intl use the system timezone
function getActiveTimeZone() {
  const timezone =
    user_settings && typeof user_settings.timezone === "string"
      ? user_settings.timezone.trim()
      : "";

  //Cached? Then we already know if it is usable
  if (timezone === cached_timezone_input) {
    return cached_timezone_value;
  }

  cached_timezone_input = timezone;
  cached_timezone_value =
    timezone !== "" && isValidTimeZone(timezone) ? timezone : undefined;
  return cached_timezone_value;
}

//Gets the current hour (0-23) in the user's timezone
function getActiveHour() {
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    hourCycle: "h23",
    timeZone: getActiveTimeZone(),
  }).format(new Date());
  return parseInt(parts, 10);
}

//Gets and sets the time
//Sets the time based off of the users preference
function getSetTime() {
  const hours24 = user_settings.clock24hr; //gets the user's preference for 24 hour clock
  const time = new Date(); //creates a new Date object
  //sets the time on the webpage based on the user's preference for 12 or 24 hour clock
  document.getElementById("clock").innerHTML = time.toLocaleString("en-US", {
    hour: "numeric",
    minute: "numeric",
    hourCycle: hours24 ? "h23" : "h12",
    timeZone: getActiveTimeZone(), //undefined means the system timezone
  });
  return time; //returns the current time
}
