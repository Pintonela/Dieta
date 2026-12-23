import { formatWorkoutDate, formatWorkoutDuration, summarizeWorkout } from "./orbe-training-core.mjs";

const apiMeta = document.querySelector('meta[name="orbe-api-base"]');
const apiBase = (apiMeta?.content || "").replace(/\/$/, "");
const state = {
  workouts: [],
  exercises: [],
  routines: [],
  page: 0,
  pageCount: null,
  loaded: false,
  loading: false,
  lastSyncedAt: null,
};
const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

function setStatus(message, tone = "muted") {
  const node = $("trainingStatus");
  if (!node) return;
  node.textContent = message;
  node.className = tone === "error" ? "text-xs text-rose-300 mt-1" :
    tone === "success" ? "text-xs text-emerald-300 mt-1" : "text-xs text-slate-400 mt-1";
}

async function api(path) {
  if (!apiBase) throw new Error("A API principal do ORBE não está configurada.");
  const response = await fetch(apiBase + path, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      const login = $("trainingAccessLogin");
      if (login) {
        login.href = apiBase + "/training/workouts?page=1&pageSize=20";
        login.classList.remove("hidden");
      }
      throw new Error("A autenticação expirou ou não foi autorizada. Entre no Cloudflare Access e tente novamente.");
    }
    if (response.status === 503) throw new Error("A integração Hevy não está configurada no Worker principal.");
    throw new Error("Não foi possível consultar a Hevy (" + response.status + ").");
  }
  return response.json();
}

function renderWorkouts() {
  const list = $("trainingWorkoutList");
  $("trainingWorkoutCount").textContent = state.workouts.length + " sessões";
  if (!state.workouts.length) {
    list.innerHTML = '<div class="rounded-2xl border border-dashed border-slate-700 p-5 text-center text-xs text-slate-400">Nenhum treino carregado. Use Atualizar para consultar seu histórico.</div>';
  } else {
    list.innerHTML = state.workouts.map((workout, index) => {
      const summary = summarizeWorkout(workout);
      return '<button type="button" data-workout-index="' + index + '" class="w-full text-left rounded-2xl border border-slate-800 bg-surface hover:border-violet-400/40 p-4 transition flex items-center justify-between gap-3">' +
        '<span class="min-w-0"><span class="block text-sm font-bold text-white">' + escapeHtml(workout.title) + '</span>' +
        '<span class="block text-[11px] text-slate-400 mt-1">' + escapeHtml(formatWorkoutDate(workout.startTime)) + ' · ' +
        summary.exerciseCount + ' exercícios · ' + summary.setCount + ' séries · ' + escapeHtml(formatWorkoutDuration(workout.durationSeconds)) +
        '</span></span><span class="text-violet-300 text-xl">›</span></button>';
    }).join("");
    list.querySelectorAll("[data-workout-index]").forEach((button) => {
      button.addEventListener("click", () => openWorkout(state.workouts[Number(button.dataset.workoutIndex)]));
    });
  }
  $("trainingLoadMore").classList.toggle("hidden", !(state.pageCount && state.page < state.pageCount));
}

function renderExercises() {
  const query = $("trainingExerciseSearch").value.trim().toLocaleLowerCase("pt-BR");
  const filtered = state.exercises.filter((item) => item.title.toLocaleLowerCase("pt-BR").includes(query));
  $("trainingExerciseCount").textContent = state.exercises.length + " exercícios";
  $("trainingExerciseList").innerHTML = filtered.length ? filtered.map((item) =>
    '<article class="rounded-2xl border border-slate-800 bg-surface p-3"><h3 class="text-sm font-bold text-white">' + escapeHtml(item.title) +
    '</h3><p class="text-[11px] text-slate-400 mt-1">' +
    escapeHtml([item.primaryMuscleGroup, item.equipment, item.isCustom ? "Personalizado" : ""].filter(Boolean).join(" · ") || "Detalhes não informados") +
    '</p></article>').join("") :
    '<div class="col-span-full rounded-2xl border border-dashed border-slate-700 p-5 text-center text-xs text-slate-400">Nenhum exercício encontrado.</div>';
}

function renderRoutines() {
  $("trainingRoutineCount").textContent = state.routines.length + " rotinas";
  $("trainingRoutineList").innerHTML = state.routines.length ? state.routines.map((routine, index) =>
    '<article class="rounded-2xl border border-slate-800 bg-surface p-4"><div class="flex items-center justify-between gap-2"><h3 class="text-sm font-bold text-white">' +
    escapeHtml(routine.title) + '</h3><span class="text-[10px] text-slate-400">' + routine.exercises.length + ' exercícios</span></div>' +
    '<div class="mt-3 space-y-2">' + routine.exercises.map((exercise) =>
      '<div class="flex items-center justify-between gap-2 border-t border-slate-800 pt-2"><span class="text-xs text-slate-200">' + escapeHtml(exercise.title) +
      '</span><span class="text-[10px] text-slate-400">' + exercise.sets.length + ' séries' +
      (exercise.restSeconds === null ? "" : ' · ' + exercise.restSeconds + ' s descanso') + '</span></div>').join("") +
    '</div></article>').join("") :
    '<div class="rounded-2xl border border-dashed border-slate-700 p-5 text-center text-xs text-slate-400">Nenhuma rotina encontrada na conta Hevy.</div>';
}

async function openWorkout(workout) {
  const dialog = $("trainingWorkoutDialog");
  $("trainingDetailTitle").textContent = workout.title;
  $("trainingDetailMeta").textContent = formatWorkoutDate(workout.startTime) + " · " + formatWorkoutDuration(workout.durationSeconds);
  $("trainingDetailContent").innerHTML = '<p class="text-xs text-slate-400">Carregando detalhes completos…</p>';
  dialog.showModal();
  try {
    const result = await api("/training/workouts/" + encodeURIComponent(workout.id));
    const item = result.item;
    $("trainingDetailMeta").textContent = formatWorkoutDate(item.startTime) + " · " + formatWorkoutDuration(item.durationSeconds);
    $("trainingDetailContent").innerHTML = item.exercises.length ? item.exercises.map((exercise, index) => {
      const rows = exercise.sets.map((set, setIndex) =>
        '<tr><td>' + (set.index ?? setIndex + 1) + '</td><td>' + escapeHtml(set.type || "—") + '</td><td>' +
        (set.weightKg ?? "—") + '</td><td>' + (set.reps ?? "—") + '</td><td>' + (set.rpe ?? "—") + '</td><td>' +
        (set.durationSeconds ?? "—") + '</td></tr>').join("");
      return '<article class="border-t border-slate-800 py-4"><h3 class="text-sm font-bold text-white">' + (index + 1) + ". " + escapeHtml(exercise.title) +
        '</h3><p class="text-[11px] text-slate-400 mt-1">' + (exercise.restSeconds === null ? "Descanso não informado" : "Descanso planejado: " + exercise.restSeconds + " s") +
        '</p>' + (exercise.notes ? '<p class="text-xs text-slate-400 mt-2">' + escapeHtml(exercise.notes) + '</p>' : "") +
        (rows ? '<div class="overflow-x-auto"><table class="training-set-table mt-3"><thead><tr><th>Série</th><th>Tipo</th><th>Kg</th><th>Reps</th><th>RPE</th><th>Seg.</th></tr></thead><tbody>' + rows +
        '</tbody></table></div>' : '<p class="text-xs text-slate-500 mt-2">Sem séries retornadas pela Hevy.</p>') + '</article>';
    }).join("") : '<p class="text-xs text-slate-400">A Hevy não retornou exercícios para esta sessão.</p>';
  } catch (error) {
    $("trainingDetailContent").innerHTML = '<p class="text-xs text-rose-300">' + escapeHtml(error.message) + '</p>';
  }
}

async function loadTraining({ append = false } = {}) {
  if (state.loading) return;
  state.loading = true;
  const button = $("trainingSyncButton");
  button.disabled = true;
  button.textContent = "Sincronizando…";
  setStatus("Consultando histórico, exercícios e rotinas da Hevy…");
  try {
    const nextPage = append ? state.page + 1 : 1;
    const [workouts, exercises, routines] = await Promise.all([
      api("/training/workouts?page=" + nextPage + "&pageSize=20"),
      append ? Promise.resolve(null) : api("/training/exercises?page=1&pageSize=20"),
      append ? Promise.resolve(null) : api("/training/routines?page=1&pageSize=20"),
    ]);
    const incoming = workouts.items || [];
    state.workouts = append ? [...state.workouts, ...incoming] : incoming;
    state.page = nextPage;
    state.pageCount = Number.isSafeInteger(workouts.pageCount) ? workouts.pageCount :
      (incoming.length === 20 ? nextPage + 1 : nextPage);
    if (!append) {
      state.exercises = exercises.items || [];
      state.routines = routines.items || [];
      renderExercises();
      renderRoutines();
    }
    state.loaded = true;
    state.lastSyncedAt = new Date();
    $("trainingLastSync").textContent = state.lastSyncedAt.toLocaleString("pt-BR");
    $("trainingAccessLogin").classList.add("hidden");
    renderWorkouts();
    setStatus("Sincronização concluída. Os dados exibidos foram retornados pela sua conta Hevy.", "success");
  } catch (error) {
    setStatus(error.message, "error");
  } finally {
    state.loading = false;
    button.disabled = false;
    button.textContent = "↻ Atualizar Hevy";
  }
}

function activateTrainingView(view) {
  document.querySelectorAll("[data-training-view]").forEach((button) => {
    const active = button.dataset.trainingView === view;
    button.classList.toggle("bg-violet-500/20", active);
    button.classList.toggle("text-violet-200", active);
    button.classList.toggle("border-violet-400/40", active);
    button.classList.toggle("text-slate-400", !active);
    button.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll(".training-view-panel").forEach((panel) => {
    panel.classList.toggle("hidden", panel.id !== "training-view-" + view);
  });
}

function init() {
  if (!$("tab-treinos")) return;
  document.querySelector('[data-tab="treinos"]')?.addEventListener("click", () => {
    if (!state.loaded && !state.loading) loadTraining();
  });
  $("trainingSyncButton")?.addEventListener("click", () => loadTraining());
  $("trainingLoadMore")?.addEventListener("click", () => loadTraining({ append: true }));
  $("trainingExerciseSearch")?.addEventListener("input", renderExercises);
  document.querySelectorAll("[data-training-view]").forEach((button) => {
    button.addEventListener("click", () => activateTrainingView(button.dataset.trainingView));
  });
  $("trainingDetailClose")?.addEventListener("click", () => $("trainingWorkoutDialog").close());
  $("trainingWorkoutDialog")?.addEventListener("click", (event) => {
    if (event.target === $("trainingWorkoutDialog")) $("trainingWorkoutDialog").close();
  });
  activateTrainingView("workouts");
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
else init();
