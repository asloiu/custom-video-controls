(function () {
  "use strict";

  const video = document.getElementById("event-video");
  const panel = document.getElementById("event-panel");
  const status = document.getElementById("event-status");
  const time = document.getElementById("event-time");
  const clickLog = document.getElementById("event-click-log");
  if (!video || !panel) return;

  const rows = Array.from(panel.querySelectorAll(".event-row"));
  const playButtons = Array.from(panel.querySelectorAll("button.event-play"));

  function formatTime(seconds) {
    return Number.isFinite(seconds) ? seconds.toFixed(1) : "0.0";
  }

  function updateTime() {
    if (!time) return;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    time.textContent = `${formatTime(video.currentTime)}s / ${formatTime(duration)}s`;
  }

  function setActiveRow(row) {
    for (const item of rows) {
      const isActive = item === row;
      item.classList.toggle("active", isActive);
      if (isActive) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
    }
    const activeButton = row ? row.querySelector("button.event-play") : null;
    if (status) status.textContent = activeButton ? `Active: ${activeButton.dataset.label}` : "Active: none";
  }

  function syncActiveToTime() {
    const current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    let activeRow = rows[0] || null;
    for (const row of rows) {
      const button = row.querySelector("button.event-play");
      const eventTime = button ? Number(button.dataset.time) : NaN;
      if (Number.isFinite(eventTime) && eventTime <= current + 0.5) activeRow = row;
    }
    if (activeRow && !activeRow.classList.contains("active")) setActiveRow(activeRow);
  }

  function logClick(label) {
    if (clickLog) clickLog.textContent = `Last clicked: ${label}`;
  }

  for (const button of playButtons) {
    button.addEventListener("click", () => {
      const row = button.closest(".event-row");
      const eventTime = Number(button.dataset.time);
      if (Number.isFinite(eventTime)) {
        try {
          video.currentTime = eventTime;
        } catch {
          // Ignore seek errors.
        }
      }
      setActiveRow(row);
      updateTime();
      logClick(`right play button — ${button.dataset.label}`);
    });
  }

  for (const leftButton of panel.querySelectorAll("button.event-play-left")) {
    leftButton.addEventListener("click", () => {
      const row = leftButton.closest(".event-row");
      const rightButton = row ? row.querySelector("button.event-play") : null;
      const eventTime = rightButton ? Number(rightButton.dataset.time) : NaN;
      if (Number.isFinite(eventTime)) {
        try {
          video.currentTime = eventTime;
        } catch {
          // Ignore seek errors.
        }
      }
      setActiveRow(row);
      updateTime();
      logClick(`left play icon — ${rightButton ? rightButton.dataset.label : "event"}`);
    });
  }

  for (const editButton of panel.querySelectorAll("button.event-edit")) {
    editButton.addEventListener("click", () => logClick(`Edit — ${editButton.getAttribute("aria-label")}`));
  }

  for (const deleteButton of panel.querySelectorAll("button.event-delete")) {
    deleteButton.addEventListener("click", () => logClick(`Delete — ${deleteButton.getAttribute("aria-label")}`));
  }

  for (const eventName of ["loadedmetadata", "durationchange", "timeupdate", "seeked"]) {
    video.addEventListener(eventName, () => {
      syncActiveToTime();
      updateTime();
    });
  }

  setActiveRow(rows[0] || null);
  updateTime();
})();
