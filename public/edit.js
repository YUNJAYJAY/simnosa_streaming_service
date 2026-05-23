const editList = document.querySelector("#editList");
const editSearchInput = document.querySelector("#editSearchInput");
const editCount = document.querySelector("#editCount");

let tracks = [];

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "요청을 처리하지 못했습니다.");
  }
  return response.json();
}

function visibleTracks() {
  const keyword = editSearchInput.value.trim().toLowerCase();
  return tracks.filter((track) => {
    return `${track.displayTitle} ${track.title} ${track.folder} ${track.tags.join(" ")}`.toLowerCase().includes(keyword);
  });
}

function render() {
  const filtered = visibleTracks();
  editCount.textContent = `${filtered.length} track${filtered.length === 1 ? "" : "s"}`;
  editList.innerHTML = "";

  filtered.forEach((track) => {
    const form = document.createElement("form");
    form.className = "edit-card";
    form.innerHTML = `
      <div>
        <p class="edit-file"></p>
        <h2></h2>
      </div>
      <label>
        <span>표시 이름</span>
        <input name="title" type="text">
      </label>
      <label>
        <span>태그</span>
        <input name="tags" type="text" placeholder="예: 보컬, 연습중, 믹싱필요">
      </label>
      <label>
        <span>메모</span>
        <textarea name="notes" rows="3" placeholder="작업 메모"></textarea>
      </label>
      <div class="edit-actions">
        <span class="save-status" aria-live="polite"></span>
        <button type="submit">저장</button>
      </div>
    `;

    form.querySelector(".edit-file").textContent = `${track.folder || "music"} · ${track.type}`;
    form.querySelector("h2").textContent = track.title;
    form.elements.title.value = track.displayTitle;
    form.elements.tags.value = track.tags.join(", ");
    form.elements.notes.value = track.notes || "";
    form.addEventListener("submit", (event) => saveTrack(event, track.id));
    editList.append(form);
  });
}

async function saveTrack(event, trackId) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = form.querySelector(".save-status");
  const body = {
    title: form.elements.title.value,
    tags: form.elements.tags.value.split(",").map((tag) => tag.trim()).filter(Boolean),
    notes: form.elements.notes.value,
  };

  status.textContent = "저장 중";
  await requestJson(`/api/tracks/${encodeURIComponent(trackId)}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
  status.textContent = "저장됨";
  await loadLibrary();
}

async function loadLibrary() {
  const data = await requestJson("/api/library", { cache: "no-store" });
  tracks = data.tracks;
  render();
}

editSearchInput.addEventListener("input", render);
loadLibrary().catch((error) => {
  editList.innerHTML = `<div class="empty"><strong>오류가 발생했습니다.</strong><span>${error.message}</span></div>`;
});
