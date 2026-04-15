// Service worker — currently used for lifecycle management only.
// Future: add context-menu "Capture Job" option here.

chrome.runtime.onInstalled.addListener(() => {
  console.log("Job Tracker extension installed.");
});
