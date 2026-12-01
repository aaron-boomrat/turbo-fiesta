/* ============================================================================
 * ui.js - HUD Interface: creature creation pop-up and dev notes
 *
 * Sections:
 * 1. Pop-up & form      : modal open/close, shortcuts, and submit
 * 2. Dev notes          : managing the scroll-to-bottom indicator
 * ============================================================================ */

// ============================================================================
// 1. Pop-up & form
// ============================================================================
export function initPopupUI({ createCreature }) {
  const popupBackdrop = document.getElementById("popup-backdrop");
  const openPopupBtn = document.getElementById("open-popup-btn");
  const closePopupBtn = document.getElementById("close-popup-btn");
  const form = document.getElementById("create-creature-form");

  // Synchronizes the visual state & accessibility attribute of the modal
  function setPopupOpen(isOpen) {
    if (!popupBackdrop) return;
    popupBackdrop.classList.toggle("is-open", isOpen);
    popupBackdrop.setAttribute("aria-hidden", String(!isOpen));
  }

  // Submit the form data, then reset and close the pop-up
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const created = await createCreature({
      name: "Machin",
      body: document.getElementById("creature-body").value,
      color: document.getElementById("creature-color").value,
      accessory: document.getElementById("creature-accessory").value,
    });

    if (created) {
      form.reset();
      document.getElementById("creature-color").value = "#ff9ebb";
      setPopupOpen(false);
    }
  });

  openPopupBtn?.addEventListener("click", () => setPopupOpen(true));
  closePopupBtn?.addEventListener("click", () => setPopupOpen(false));

  // Close by clicking on the background or pressing the Esc key
  popupBackdrop?.addEventListener("click", (event) => {
    if (event.target === popupBackdrop) setPopupOpen(false);
  });

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setPopupOpen(false);
  });

  return { setPopupOpen };
}

// ============================================================================
// 2. Dev notes
// ============================================================================
const notesBox = document.querySelector(".dev-notes");
const notesViewport = document.querySelector(".dev-notes__viewport");

// Displays the bottom arrow only if there are more notes to scroll through
function syncNotesScrollHint() {
  if (!notesBox || !notesViewport) return;
  const hasMoreDown =
    notesViewport.scrollTop + notesViewport.clientHeight < notesViewport.scrollHeight - 2;
  notesBox.classList.toggle("has-more-down", hasMoreDown);
}

notesViewport?.addEventListener("scroll", syncNotesScrollHint);
window.addEventListener("resize", syncNotesScrollHint);
syncNotesScrollHint();