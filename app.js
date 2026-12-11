/* =========================================================
   RIVIERA – MITGLIEDERPORTAL
   Rang-, Rechte- und Aufgabenverwaltung
   Schreibaktionen laufen über Supabase-RPCs
   ========================================================= */

const $ = id => document.getElementById(id);

const STATUS = ["Anwesend", "Abwesend", "Unentschuldigt", "Abgemeldet"];
const STATUS_COLORS = ["#27ae60", "#e67e22", "#e53935", "#a855f7"];

const RANK_NAMES = {
  12: "Patron",
  11: "Don",
  10: "El Cabeza",
  9: "El Contador",
  8: "El Asesor",
  7: "El Diablo",
  6: "El Calavera",
  5: "El Capitan",
  4: "Sicario",
  3: "Soldado",
  2: "El Hermano",
  1: "El Novato"
};

const PERMISSIONS = [
  ["members.view", "Mitglieder ansehen", "Mitglieder"],
  ["members.manage", "Mitglieder verwalten", "Mitglieder"],
  ["members.rank.edit", "Mitgliederränge bearbeiten", "Mitglieder"],
  ["members.tasks.view", "Aufgaben ansehen", "Mitglieder"],
  ["members.tasks.edit", "Aufgaben verwalten und zuweisen", "Mitglieder"],
  ["members.remove", "Mitglieder entfernen", "Mitglieder"],

  ["attendance.view", "Anwesenheit ansehen", "Anwesenheit"],
  ["attendance.edit", "Anwesenheit bearbeiten", "Anwesenheit"],

  ["weekly_submission.view", "Wochenabgaben ansehen", "Wochenabgabe"],
  ["weekly_submission.edit", "Wochenabgaben erstellen/bearbeiten", "Wochenabgabe"],
  ["weekly_submission.status", "Abgabestatus ändern", "Wochenabgabe"],
  ["weekly_submission.delete", "Einzelne Wochenabgaben löschen", "Wochenabgabe"],
  ["weekly_submission.history.clear", "Gesamten Wochenabgabe-Verlauf löschen", "Wochenabgabe"],

  ["main_storage.view", "Hauptlager ansehen", "Hauptlager"],
  ["main_storage.items", "Items hinzufügen", "Hauptlager"],
  ["main_storage.move", "Ein- und auslagern sowie Bestand ändern", "Hauptlager"],
  ["main_storage.items.remove", "Items entfernen", "Hauptlager"],
  ["main_storage.logs.delete", "Protokolleinträge löschen", "Hauptlager"],
  ["main_storage.logs.clear", "Gesamten Verlauf löschen", "Hauptlager"],

  ["leader_storage.view", "Leaderlager ansehen", "Leaderlager"],
  ["leader_storage.items", "Items hinzufügen", "Leaderlager"],
  ["leader_storage.move", "Ein- und auslagern sowie Bestand ändern", "Leaderlager"],
  ["leader_storage.items.remove", "Items entfernen", "Leaderlager"],
  ["leader_storage.logs.delete", "Protokolleinträge löschen", "Leaderlager"],
  ["leader_storage.logs.clear", "Gesamten Verlauf löschen", "Leaderlager"],

  ["weapon_storage.view", "Waffenlager ansehen", "Waffenlager"],
  ["weapon_storage.items", "Items hinzufügen", "Waffenlager"],
  ["weapon_storage.move", "Ein- und auslagern sowie Bestand ändern", "Waffenlager"],
  ["weapon_storage.items.remove", "Items entfernen", "Waffenlager"],
  ["weapon_storage.logs.delete", "Protokolleinträge löschen", "Waffenlager"],
  ["weapon_storage.logs.clear", "Gesamten Verlauf löschen", "Waffenlager"],

  ["permissions.grant", "Berechtigungen vergeben", "Administration"],
  ["registration.manage", "Registrierung verwalten", "Administration"],

  ["collection.view", "Abgaben ansehen", "Abgaben"],
  ["collection.edit", "Abgaben eintragen", "Abgaben"],
  ["collection.event.delete", "Einzelne Abgaben löschen", "Abgaben"],
  ["collection.history.clear", "Gesamten Abgabeverlauf löschen", "Abgaben"],
  ["collection.quote.reset", "Abgabenquoten zurücksetzen", "Abgaben"],

  ["protocols.view", "Protokolle ansehen", "Protokolle"],
  ["protocols.create", "Protokolle erstellen", "Protokolle"],
  ["protocols.edit", "Protokolle bearbeiten", "Protokolle"],
  ["protocols.delete", "Protokolle löschen", "Protokolle"]
];

let db;
let session;
let profile;
let page = "members";
let authMode = "login";
let registrationOpen = true;
let bootInProgress = false;

function getRankName(rank) {
  return RANK_NAMES[Number(rank)] || "Kein Rang";
}

function usernameToInternalEmail(username) {
  const normalized = String(username || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, ".")
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/\.+/g, ".")
    .replace(/^\.|\.$/g, "");

  if (normalized.length < 3) {
    throw new Error("Der Benutzername muss mindestens 3 gültige Zeichen enthalten.");
  }

  return normalized + "@riviera.invalid";
}

function msg(text, target = "globalMessage") {
  const element = $(target);
  if (element) element.textContent = text || "";
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

function formatDate(value) {
  if (!value) return "–";
  return new Date(value + "T12:00:00").toLocaleDateString("de-DE");
}

function formatDateTime(value) {
  if (!value) return "–";
  return new Date(value).toLocaleString("de-DE");
}

function isAdmin() {
  return !!profile &&
    ["founder_admin", "admin"].includes(profile.role);
}

function can(permission) {
  return !!profile && (
    isAdmin() ||
    profile.permissions?.includes(permission)
  );
}

async function rpc(name, args = {}) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data;
}

function confirmAction(message) {
  return window.confirm(message);
}

function showError(error) {
  alert(error?.message || "Ein Fehler ist aufgetreten.");
}

function normalizePermissionResult(data) {
  if (!Array.isArray(data)) return [];

  return data
    .map(item => typeof item === "string" ? item : item.permission)
    .filter(Boolean);
}

function rankLabel(rank) {
  return rank == null ? "Kein Rang" : `${rank} – ${getRankName(rank)}`;
}

function memberLabel(member) {
  return member.username || member.display_name || "Mitglied";
}

/* =========================================================
   PROFIL UND BERECHTIGUNGEN
   ========================================================= */

async function loadProfile() {
  const { data, error } = await db.from("profiles")
    .select("id,email,username,display_name,rank,role,active,created_at")
    .eq("id", session.user.id)
    .single();

  if (error) throw error;

  profile = data;

  const permissions = await rpc("get_my_permissions");
  profile.permissions = normalizePermissionResult(permissions);
}

/* =========================================================
   START UND AUTHENTIFIZIERUNG
   ========================================================= */

async function init() {
  const config = window.RIVIERA_CONFIG;

  if (
    !config ||
    !config.SUPABASE_URL ||
    !config.SUPABASE_ANON_KEY ||
    config.SUPABASE_URL.includes("DEIN-PROJEKT")
  ) {
    msg("Bitte zuerst config.js mit deinen Supabase-Projektdaten einrichten.", "authMessage");
    return;
  }

  if (!window.supabase) {
    msg("Supabase konnte nicht geladen werden.", "authMessage");
    return;
  }

  db = window.supabase.createClient(
    config.SUPABASE_URL,
    config.SUPABASE_ANON_KEY
  );

  const { data, error } = await db.auth.getSession();

  if (error) {
    msg(error.message, "authMessage");
    return;
  }

  session = data.session;

  document.querySelectorAll("[data-auth-tab]").forEach(button => {
    button.onclick = () => setAuthMode(button.dataset.authTab);
  });

  const authForm = $("authForm");

  if (!authForm) {
    msg("Das Anmeldeformular wurde nicht gefunden.", "authMessage");
    return;
  }

  authForm.onsubmit = authSubmit;

  $("logout")?.addEventListener("click", async () => {
    await db.auth.signOut();
  });

  document.querySelectorAll("[data-page]").forEach(button => {
    button.onclick = () => showPage(button.dataset.page);
  });

  db.auth.onAuthStateChange((_event, newSession) => {
    session = newSession;
    setTimeout(() => boot(), 0);
  });

  await boot();
}

function setAuthMode(mode) {
  authMode = mode;

  document.querySelectorAll("[data-auth-tab]").forEach(button => {
    button.classList.toggle("active", button.dataset.authTab === mode);
  });

  if ($("authSubmit")) {
    $("authSubmit").textContent =
      mode === "login" ? "Anmelden" : "Registrieren";
  }

  if ($("password")) {
    $("password").autocomplete =
      mode === "login" ? "current-password" : "new-password";
  }

  msg("", "authMessage");
}

async function authSubmit(event) {
  event.preventDefault();

  const username = $("username")?.value.trim();
  const password = $("password")?.value;

  if (!username || !password) {
    msg("Bitte Benutzername und Passwort eingeben.", "authMessage");
    return;
  }

  msg("Bitte warten …", "authMessage");

  try {
    const email = usernameToInternalEmail(username);

    if (authMode === "signup") {
      const { data, error } = await db.auth.signUp({
        email,
        password,
        options: {
          data: {
            username,
            display_name: username
          }
        }
      });

      if (error) throw error;

      if (data.session) {
        session = data.session;
        await boot();
      } else {
        msg(
          "Registrierung angelegt. Bitte prüfe die Supabase-Einstellungen.",
          "authMessage"
        );
      }
    } else {
      const { data, error } = await db.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;
      if (!data.session) throw new Error("Keine Sitzung erhalten.");

      session = data.session;
      await boot();
    }
  } catch (error) {
    msg(error.message, "authMessage");
  }
}

/* =========================================================
   APP BOOT
   ========================================================= */

async function boot() {
  if (!db || bootInProgress) return;

  bootInProgress = true;

  try {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;

    session = data.session;

    if (!session) {
      profile = null;
      $("appView")?.classList.add("hidden");
      $("authView")?.classList.remove("hidden");
      return;
    }

    await loadProfile();

    if (!profile || !profile.active) {
      throw new Error("Dieses Konto ist deaktiviert.");
    }

    $("authView")?.classList.add("hidden");
    $("appView")?.classList.remove("hidden");

    if ($("currentUser")) {
      $("currentUser").textContent = memberLabel(profile);
    }

    if ($("rolePill")) {
      $("rolePill").textContent = isAdmin()
        ? profile.role === "founder_admin" ? "Gründer-Admin" : "Admin"
        : rankLabel(profile.rank);
    }

    updateNavigation();

    await loadRegistrationState();
    await renderPage();
  } catch (error) {
    console.error("Fehler beim Öffnen der Hauptseite:", error);
    msg(error.message || "Die Hauptseite konnte nicht geladen werden.", "authMessage");
    $("appView")?.classList.add("hidden");
    $("authView")?.classList.remove("hidden");
  } finally {
    bootInProgress = false;
  }
}/* =========================================================
   NAVIGATION UND BERECHTIGUNGEN
   ========================================================= */

function updateNavigation() {
  const adminAccess = isAdmin() || can("permissions.grant");

  $("adminNav")?.classList.toggle("hidden", !adminAccess);

  const collectionAccess = [
    "collection.view",
    "collection.edit",
    "collection.event.delete",
    "collection.history.clear",
    "collection.quote.reset"
  ].some(can);

  $("collectionNav")?.classList.toggle("hidden", !collectionAccess);

  let protocolNav = document.querySelector('[data-page="protocols"]');

  const protocolAccess = [
    "protocols.view",
    "protocols.create",
    "protocols.edit",
    "protocols.delete"
  ].some(can);

  if (protocolAccess && !protocolNav) {
    protocolNav = document.createElement("button");
    protocolNav.type = "button";
    protocolNav.dataset.page = "protocols";
    protocolNav.textContent = "Protokolle";

    const sample = document.querySelector("[data-page]");
    if (sample) protocolNav.className = sample.className;

    const navParent =
      $("adminNav")?.parentElement ||
      $("collectionNav")?.parentElement ||
      sample?.parentElement;

    if (navParent) {
      if ($("adminNav")?.parentElement === navParent) {
        navParent.insertBefore(protocolNav, $("adminNav"));
      } else {
        navParent.appendChild(protocolNav);
      }
    }
  }

  if (protocolNav) {
    protocolNav.classList.toggle("hidden", !protocolAccess);
    protocolNav.onclick = () => showPage("protocols");
  }

  document.querySelectorAll("[data-page]").forEach(button => {
    const target = button.dataset.page;

    const permissionMap = {
      attendance: ["attendance.view", "attendance.edit"],

      "weekly-submission": [
        "weekly_submission.view",
        "weekly_submission.edit",
        "weekly_submission.status",
        "weekly_submission.delete",
        "weekly_submission.history.clear"
      ],

      "main-storage": [
        "main_storage.view",
        "main_storage.items",
        "main_storage.move",
        "main_storage.items.remove",
        "main_storage.logs.delete",
        "main_storage.logs.clear"
      ],

      "leader-storage": [
        "leader_storage.view",
        "leader_storage.items",
        "leader_storage.move",
        "leader_storage.items.remove",
        "leader_storage.logs.delete",
        "leader_storage.logs.clear"
      ],

      "weapon-storage": [
        "weapon_storage.view",
        "weapon_storage.items",
        "weapon_storage.move",
        "weapon_storage.items.remove",
        "weapon_storage.logs.delete",
        "weapon_storage.logs.clear"
      ]
    };

    if (permissionMap[target]) {
      button.classList.toggle(
        "hidden",
        !permissionMap[target].some(can)
      );
    }
  });
}

async function loadRegistrationState() {
  try {
    registrationOpen = await rpc("get_registration_open");
  } catch (_error) {
    registrationOpen = true;
  }
}

/* =========================================================
   SEITENWECHSEL
   ========================================================= */

function showPage(nextPage) {
  page = nextPage;

  document.querySelectorAll("[data-page]").forEach(button => {
    button.classList.toggle("active", button.dataset.page === nextPage);
  });

  const titles = {
    members: "Mitglieder",
    attendance: "Anwesenheitsliste",
    "weekly-submission": "Wochenabgabe",
    "main-storage": "Hauptlager",
    "leader-storage": "Leaderlager",
    "weapon-storage": "Waffenlager",
    admin: "Admin & Rechte",
    collection: "Abgaben",
    protocols: "Protokolle"
  };

  if ($("pageTitle")) {
    $("pageTitle").textContent = titles[nextPage] || "RIVIERA";
  }

  renderPage().catch(error => {
    console.error(error);
    msg(error.message);
  });
}

async function renderPage() {
  const content = $("pageContent");

  if (!content) {
    throw new Error("Der Seitenbereich wurde nicht gefunden.");
  }

  content.innerHTML = "";
  msg("");

  if (page === "members") return renderMembers(content);
  if (page === "attendance") return renderAttendance(content);
  if (page === "weekly-submission") return renderWeeklySubmission(content);

  if (page.endsWith("storage")) {
    return renderStorage(content, page.replace("-", "_"));
  }

  if (page === "admin") return renderAdmin(content);
  if (page === "collection") return renderCollection(content);
  if (page === "protocols") return renderProtocols(content);
}

function noAccess(content) {
  content.innerHTML =
    '<div class="panel">Du hast für diesen Bereich keine Berechtigung.</div>';
}

/* =========================================================
   MITGLIEDERÜBERSICHT
   ========================================================= */

async function renderMembers(content) {
  if (!can("members.view")) return noAccess(content);

  const { data: members, error } = await db.from("profiles")
    .select("id,username,display_name,rank,role,active")
    .eq("active", true)
    .order("rank", { ascending: false });

  if (error) throw error;

  let assignments = [];

  if (can("members.tasks.view") || can("members.tasks.edit")) {
    assignments = await rpc("get_member_task_assignments");
  }

  const tasksByMember = new Map();

  (assignments || []).forEach(task => {
    if (!tasksByMember.has(task.user_id)) {
      tasksByMember.set(task.user_id, []);
    }

    tasksByMember.get(task.user_id).push(task);
  });

  content.innerHTML = `
    <section class="panel">
      <div class="toolbar">
        <div>
          <h2>Mitgliederübersicht</h2>
          <p class="subtle">
            Rang 12 ist der höchste Rang. Aufgaben werden durch die Administration verwaltet.
          </p>
        </div>
        <strong>${members.length} Mitglieder</strong>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Mitglied</th>
              <th>Rang</th>
              <th>Aufgaben</th>
            </tr>
          </thead>

          <tbody>
            ${members.map(member => {
              const tasks = tasksByMember.get(member.id) || [];

              return `
                <tr>
                  <td>${esc(memberLabel(member))}</td>
                  <td>${esc(rankLabel(member.rank))}</td>
                  <td>
                    ${
                      can("members.tasks.view") || can("members.tasks.edit")
                        ? tasks.length
                          ? tasks.map(task => `
                              <div class="task-entry">
                                <strong>${esc(task.title)}</strong>
                                ${task.description
                                  ? `<div class="subtle">${esc(task.description)}</div>`
                                  : ""}
                                <div class="subtle">
                                  ${task.completed ? "Erledigt" : "Offen"}
                                </div>
                              </div>
                            `).join("")
                          : '<span class="subtle">Keine Aufgaben zugewiesen</span>'
                        : '<span class="subtle">Keine Aufgabenberechtigung</span>'
                    }
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

/* =========================================================
   ANWESENHEIT
   ========================================================= */

async function renderAttendance(content) {
  if (!can("attendance.view") && !can("attendance.edit")) {
    return noAccess(content);
  }

  const { data: members, error } = await db.from("profiles")
    .select("id,username,display_name,rank")
    .eq("active", true)
    .order("rank", { ascending: false });

  if (error) throw error;

  const days = Array.from({ length: 28 }, (_, index) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - index);
    return date;
  });

  const start = dateKey(days[27]);
  const end = dateKey(days[0]);

  const { data: records, error: recordError } = await db.from("attendance")
    .select("user_id,day,status")
    .gte("day", start)
    .lte("day", end);

  if (recordError) throw recordError;

  const lookup = new Map((records || []).map(record => [
    record.user_id + "|" + record.day,
    record.status
  ]));

  content.innerHTML = `
    <div class="panel">
      <h2>Letzte 28 Tage</h2>
      <p class="subtle">Der neueste Tag steht links.</p>

      <div class="attendance-grid">
        <table>
          <thead>
            <tr>
              <th>Mitglied</th>
              ${days.map(date => `
                <th>${date.toLocaleDateString("de-DE", {
                  day: "2-digit",
                  month: "2-digit"
                })}</th>
              `).join("")}
            </tr>
          </thead>

          <tbody>
            ${members.map(member => `
              <tr>
                <td>${esc(memberLabel(member))}</td>

                ${days.map(date => {
                  const status = lookup.get(
                    member.id + "|" + dateKey(date)
                  );

                  return `
                    <td>
                      ${
                        can("attendance.edit")
                          ? `
                            <button
                              class="attendance-cell"
                              data-user="${member.id}"
                              data-day="${dateKey(date)}"
                              data-status="${status ?? -1}"
                              style="background:${status == null ? "#393939" : STATUS_COLORS[status]}">
                              ${status == null ? "·" : STATUS[status]?.slice(0, 1)}
                            </button>
                          `
                          : `
                            <span class="status">
                              ${status == null ? "–" : STATUS[status]}
                            </span>
                          `
                      }
                    </td>
                  `;
                }).join("")}
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <h2>Gesamtstatistik</h2>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Mitglied</th>
              ${STATUS.map(status => `<th>${status}</th>`).join("")}
            </tr>
          </thead>

          <tbody>
            ${members.map(member => `
              <tr data-stat="${member.id}">
                <td>${esc(memberLabel(member))}</td>
                <td colspan="4">Wird geladen …</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  content.querySelectorAll(".attendance-cell").forEach(button => {
    button.onclick = async () => {
      const next = (Number(button.dataset.status) + 1) % 4;

      try {
        await rpc("set_attendance", {
          target_user: button.dataset.user,
          attendance_day: button.dataset.day,
          new_status: next
        });

        await renderAttendance(content);
      } catch (error) {
        showError(error);
      }
    };
  });

  const { data: stats, error: statsError } =
    await db.from("attendance_stats").select("*");

  if (statsError) throw statsError;

  members.forEach(member => {
    const stat = (stats || []).find(item => item.user_id === member.id);
    const row = content.querySelector(`[data-stat="${member.id}"]`);

    if (!row) return;

    const counts = stat
      ? [
          stat.present_count,
          stat.absent_count,
          stat.unexcused_count,
          stat.excused_count
        ]
      : [0, 0, 0, 0];

    row.innerHTML =
      `<td>${esc(memberLabel(member))}</td>` +
      counts.map(number => `<td>${number || 0}</td>`).join("");
  });
}

/* =========================================================
   WOCHENABGABE
   ========================================================= */

async function renderWeeklySubmission(content) {
  const allowed = [
    "weekly_submission.view",
    "weekly_submission.edit",
    "weekly_submission.status",
    "weekly_submission.delete",
    "weekly_submission.history.clear"
  ].some(can);

  if (!allowed) return noAccess(content);

  const mayCreate = can("weekly_submission.edit");
  const mayChangeStatus = can("weekly_submission.status");
  const mayDelete = can("weekly_submission.delete");
  const mayClear = can("weekly_submission.history.clear");

  const { data: members, error: memberError } = await db.from("profiles")
    .select("id,username,display_name,rank")
    .eq("active", true)
    .order("rank", { ascending: false });

  if (memberError) throw memberError;

  const { data: submissions, error: submissionError } =
    await db.from("weekly_submissions")
      .select("id,item_name,quantity,due_date,created_by,created_at")
      .order("created_at", { ascending: false });

  if (submissionError) throw submissionError;

  const ids = (submissions || []).map(item => item.id);
  let assignments = [];

  if (ids.length) {
    const { data, error } = await db.from("weekly_submission_members")
      .select("id,submission_id,user_id,submitted,submitted_at")
      .in("submission_id", ids);

    if (error) throw error;
    assignments = data || [];
  }

  const { data: allProfiles, error: profileError } =
    await db.from("profiles").select("id,username,display_name");

  if (profileError) throw profileError;

  const names = new Map((allProfiles || []).map(member => [
    member.id,
    memberLabel(member)
  ]));

  const grouped = new Map();

  assignments.forEach(item => {
    if (!grouped.has(item.submission_id)) {
      grouped.set(item.submission_id, []);
    }

    grouped.get(item.submission_id).push(item);
  });

  content.innerHTML = `
    ${mayCreate ? `
      <div class="panel">
        <h2>Neue Wochenabgabe erstellen</h2>

        <form id="weeklySubmissionForm">
          <div class="grid-two">
            <label class="field">
              Item
              <input id="weeklyItemName" maxlength="120" required>
            </label>

            <label class="field">
              Anzahl pro Mitglied
              <input id="weeklyQuantity" type="number" min="1" step="1" required>
            </label>
          </div>

          <label class="field">
            Abgabefrist
            <input id="weeklyDueDate" type="date" required>
          </label>

          <div class="field">
            <strong>Mitglieder auswählen</strong>

            <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0;">
              <button type="button" class="outline-button small" id="weeklySelectAll">
                Alle auswählen
              </button>

              <button type="button" class="outline-button small" id="weeklySelectNone">
                Auswahl aufheben
              </button>
            </div>

            <div class="panel" style="max-height:240px;overflow-y:auto;padding:12px;">
              ${members.map(member => `
                <label class="checkline">
                  <input type="checkbox" class="weekly-member-check" value="${member.id}">
                  ${esc(memberLabel(member))} · ${esc(rankLabel(member.rank))}
                </label>
              `).join("")}
            </div>
          </div>

          <button class="gold-button" type="submit">Wochenabgabe erstellen</button>
        </form>
      </div>
    ` : ""}

    <div class="panel">
      <div class="toolbar" style="justify-content:space-between;">
        <div>
          <h2>Wochenabgaben & Verlauf</h2>
          <p class="subtle">Grün bedeutet abgegeben, Rot bedeutet noch offen.</p>
        </div>

        ${mayClear
          ? '<button class="outline-button danger" id="clearWeeklyHistory">Gesamten Verlauf löschen</button>'
          : ""}
      </div>

      <div id="weeklyHistory">
        ${(submissions || []).length
          ? submissions.map(item => {
              const assigned = grouped.get(item.id) || [];
              const done = assigned.filter(entry => entry.submitted).length;

              return `
                <div class="panel" style="margin-bottom:14px;">
                  <div class="toolbar" style="justify-content:space-between;">
                    <div>
                      <h3>${esc(item.item_name)}</h3>

                      <div class="subtle">
                        ${item.quantity} Stück pro Mitglied · Frist: ${formatDate(item.due_date)}
                      </div>

                      <div class="subtle">${formatDateTime(item.created_at)}</div>
                    </div>

                    <div>
                      <strong>${done} / ${assigned.length} abgegeben</strong>
                      <div class="subtle">${assigned.length - done} noch offen</div>

                      ${mayCreate
                        ? `<button class="outline-button small weekly-edit"
                            data-id="${item.id}"
                            data-item="${esc(item.item_name)}"
                            data-quantity="${item.quantity}"
                            data-date="${item.due_date}">
                            Angaben bearbeiten
                          </button>`
                        : ""}

                      ${mayDelete
                        ? `<button class="outline-button small danger weekly-delete"
                            data-id="${item.id}"
                            data-item="${esc(item.item_name)}">
                            Abgabe löschen
                          </button>`
                        : ""}
                    </div>
                  </div>

                  ${assigned.map(entry => {
                    const submitted = !!entry.submitted;

                    return `
                      <div style="padding:9px;margin:6px 0;border-radius:8px;background:${submitted ? "rgba(39,174,96,.13)" : "rgba(229,57,53,.13)"};">
                        <strong>${esc(names.get(entry.user_id) || "Unbekannt")}</strong>

                        <div class="subtle">
                          ${submitted ? "Abgegeben" : "Nicht abgegeben"}
                        </div>

                        ${entry.submitted_at
                          ? `<div class="subtle">${formatDateTime(entry.submitted_at)}</div>`
                          : ""}

                        ${mayChangeStatus
                          ? `<button class="outline-button small weekly-status"
                              data-id="${entry.id}"
                              data-submitted="${submitted}">
                              ${submitted ? "Zurück auf offen" : "Als abgegeben markieren"}
                            </button>`
                          : ""}
                      </div>
                    `;
                  }).join("") || '<p class="subtle">Keine Mitglieder zugeordnet.</p>'}
                </div>
              `;
            }).join("")
          : '<p class="subtle">Es wurden noch keine Wochenabgaben erstellt.</p>'
        }
      </div>
    </div>
  `;

  $("weeklySelectAll")?.addEventListener("click", () => {
    content.querySelectorAll(".weekly-member-check")
      .forEach(check => check.checked = true);
  });

  $("weeklySelectNone")?.addEventListener("click", () => {
    content.querySelectorAll(".weekly-member-check")
      .forEach(check => check.checked = false);
  });

  $("clearWeeklyHistory")?.addEventListener("click", async () => {
    if (!confirmAction("Den gesamten Wochenabgabe-Verlauf löschen?")) return;

    try {
      await rpc("clear_weekly_submission_history");
      await renderWeeklySubmission(content);
    } catch (error) {
      showError(error);
    }
  });

  content.querySelectorAll(".weekly-delete").forEach(button => {
    button.onclick = async () => {
      if (!confirmAction(`Wochenabgabe "${button.dataset.item}" löschen?`)) return;

      try {
        await rpc("delete_weekly_submission", {
          p_submission_id: button.dataset.id
        });

        await renderWeeklySubmission(content);
      } catch (error) {
        showError(error);
      }
    };
  });

  $("weeklySubmissionForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const itemName = $("weeklyItemName")?.value.trim();
    const quantity = Number($("weeklyQuantity")?.value);
    const dueDate = $("weeklyDueDate")?.value;

    const memberIds = [
      ...content.querySelectorAll(".weekly-member-check:checked")
    ].map(check => check.value);

    if (!itemName) return alert("Bitte einen Itemnamen eingeben.");

    if (!Number.isInteger(quantity) || quantity < 1) {
      return alert("Bitte eine gültige Anzahl eingeben.");
    }

    if (!dueDate) return alert("Bitte eine Frist auswählen.");
    if (!memberIds.length) return alert("Bitte Mitglieder auswählen.");

    try {
      await rpc("create_weekly_submission", {
        p_item_name: itemName,
        p_quantity: quantity,
        p_due_date: dueDate,
        p_member_ids: memberIds
      });

      await renderWeeklySubmission(content);
    } catch (error) {
      showError(error);
    }
  });

  content.querySelectorAll(".weekly-edit").forEach(button => {
    button.onclick = async () => {
      const item = prompt("Itemname:", button.dataset.item);
      if (item === null || !item.trim()) return;

      const quantity = Number(
        prompt("Anzahl pro Mitglied:", button.dataset.quantity)
      );

      if (!Number.isInteger(quantity) || quantity < 1) {
        return alert("Ungültige Anzahl.");
      }

      const date = prompt("Neue Frist (JJJJ-MM-TT):", button.dataset.date);

      if (date === null || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return alert("Ungültiges Datum.");
      }

      try {
        await rpc("update_weekly_submission", {
          p_submission_id: button.dataset.id,
          p_item_name: item.trim(),
          p_quantity: quantity,
          p_due_date: date
        });

        await renderWeeklySubmission(content);
      } catch (error) {
        showError(error);
      }
    };
  });

  content.querySelectorAll(".weekly-status").forEach(button => {
    button.onclick = async () => {
      try {
        await rpc("set_weekly_submission_status", {
          p_assignment_id: button.dataset.id,
          p_submitted: button.dataset.submitted !== "true"
        });

        await renderWeeklySubmission(content);
      } catch (error) {
        showError(error);
      }
    };
  });
}/* =========================================================
   LAGER – HAUPTLAGER, LEADERLAGER, WAFFENLAGER
   ========================================================= */

async function renderStorage(content, prefix) {
  const permissions = [
    prefix + ".view",
    prefix + ".items",
    prefix + ".move",
    prefix + ".items.remove",
    prefix + ".logs.delete",
    prefix + ".logs.clear"
  ];

  if (!permissions.some(can)) return noAccess(content);

  const storageNames = {
    main_storage: "Hauptlager",
    leader_storage: "Leaderlager",
    weapon_storage: "Waffenlager"
  };

  const storageName = storageNames[prefix];

  if (!storageName) {
    throw new Error("Unbekannter Lagerbereich.");
  }

  const { data: items, error } = await db.from("inventory_items")
    .select("id,name,quantity")
    .eq("storage", prefix)
    .eq("active", true)
    .order("name");

  if (error) throw error;

  const { data: logs, error: logError } = await db.from("inventory_logs")
    .select("id,action,item_name,quantity,note,created_at,actor_name")
    .eq("storage", prefix)
    .order("created_at", { ascending: false })
    .limit(200);

  if (logError) throw logError;

  const mayAdd = can(prefix + ".items");
  const mayMove = can(prefix + ".move");
  const mayRemove = can(prefix + ".items.remove");
  const mayDeleteLog = can(prefix + ".logs.delete");
  const mayClear = can(prefix + ".logs.clear");

  content.innerHTML = `
    <div class="panel">
      <h2>Bestand – ${storageName}</h2>

      ${mayAdd ? `
        <form id="newItem" class="inline-form">
          <input
            id="itemName"
            placeholder="Neues Item anlegen"
            maxlength="120"
            required
          >
          <button class="gold-button small" type="submit">
            Item hinzufügen
          </button>
        </form>
      ` : ""}

      ${mayMove ? `
        <div class="panel">
          <h3>Ein- und auslagern</h3>

          <form id="moveItem" class="toolbar">
            <label class="field">
              Item suchen
              <input
                id="moveItemSearch"
                placeholder="Itemnamen eingeben…"
                autocomplete="off"
                required
              >
              <input id="moveSelect" type="hidden">
              <div
                id="moveSuggestions"
                class="panel"
                style="display:none;"
              ></div>
              <div id="selectedItemInfo" class="subtle"></div>
            </label>

            <label class="field">
              Anzahl
              <input
                id="moveQty"
                type="number"
                min="1"
                step="1"
                required
              >
            </label>

            <label class="field">
              Aktion
              <select id="moveAction">
                <option value="in">Einlagern</option>
                <option value="out">Auslagern</option>
              </select>
            </label>

            <label class="field">
              Bemerkung
              <input id="moveNote" placeholder="Bemerkung">
            </label>

            <button class="gold-button" type="submit">
              Buchen
            </button>
          </form>
        </div>
      ` : ""}

      <h3>Gesamtbestand</h3>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Anzahl</th>
              ${mayMove || mayRemove ? "<th>Aktionen</th>" : ""}
            </tr>
          </thead>

          <tbody>
            ${items.map(item => `
              <tr>
                <td>${esc(item.name)}</td>
                <td><strong>${item.quantity}</strong></td>

                ${mayMove || mayRemove ? `
                  <td>
                    ${mayMove ? `
                      <button
                        class="outline-button small change-storage-quantity"
                        data-id="${item.id}"
                        data-name="${esc(item.name)}"
                        data-quantity="${item.quantity}"
                      >
                        Anzahl ändern
                      </button>
                    ` : ""}

                    ${mayRemove ? `
                      <button
                        class="outline-button small danger remove-storage-item"
                        data-id="${item.id}"
                        data-name="${esc(item.name)}"
                      >
                        Entfernen
                      </button>
                    ` : ""}
                  </td>
                ` : ""}
              </tr>
            `).join("") || `
              <tr>
                <td colspan="${mayMove || mayRemove ? 3 : 2}">
                  Noch keine Items vorhanden.
                </td>
              </tr>
            `}
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <div class="toolbar" style="justify-content:space-between;">
        <div>
          <h2>Lagerprotokolle</h2>
          <p class="subtle">
            Die letzten 200 Einträge werden angezeigt.
          </p>
        </div>

        ${mayClear ? `
          <button
            class="outline-button danger"
            id="clearStorageLogs"
          >
            Verlauf löschen
          </button>
        ` : ""}
      </div>

      ${mayClear ? `
        <label class="checkline">
          <input type="checkbox" id="resetStorageStock">
          Bestand aller aktiven Items beim Löschen ebenfalls auf 0 setzen
        </label>
      ` : ""}

      <div class="panel">
        ${logs.map(log => `
          <div class="log-entry">
            <div class="toolbar" style="justify-content:space-between;">
              <strong>${esc(log.actor_name || "Mitglied")}</strong>

              ${mayDeleteLog ? `
                <button
                  class="outline-button small danger delete-storage-log"
                  data-id="${log.id}"
                  data-item="${esc(log.item_name)}"
                  data-action="${esc(log.action)}"
                >
                  Eintrag löschen
                </button>
              ` : ""}
            </div>

            <div>
              ${
                log.action === "in"
                  ? "Eingelagert"
                  : log.action === "out"
                    ? "Ausgelagert"
                    : log.action === "set"
                      ? "Bestand geändert auf"
                      : "Gelöscht"
              }:

              ${esc(log.item_name)}

              ${
                ["in", "out", "set"].includes(log.action)
                  ? ` × ${log.quantity}`
                  : ""
              }
            </div>

            <div class="subtle">
              ${esc(log.note || "–")}
            </div>

            <div class="subtle">
              ${formatDateTime(log.created_at)}
            </div>
          </div>
          <hr>
        `).join("") || `
          <p class="subtle">Noch keine Protokolle vorhanden.</p>
        `}
      </div>
    </div>
  `;

  /* =======================================================
     ITEM HINZUFÜGEN
     ======================================================= */

  $("newItem")?.addEventListener("submit", async event => {
    event.preventDefault();

    const itemName = $("itemName")?.value.trim();

    if (!itemName) {
      return alert("Bitte einen Itemnamen eingeben.");
    }

    try {
      await rpc("add_inventory_item", {
        storage_name: prefix,
        item_name: itemName
      });

      await renderStorage(content, prefix);
    } catch (error) {
      showError(error);
    }
  });

  /* =======================================================
     ITEM-SUCHE FÜR EIN- UND AUSLAGERUNG
     ======================================================= */

  const search = $("moveItemSearch");
  const selected = $("moveSelect");
  const suggestions = $("moveSuggestions");

  if (search && selected && suggestions) {
    const updateSuggestions = () => {
      selected.value = "";

      const term = search.value.trim().toLowerCase();

      const matches = items.filter(item =>
        item.name.toLowerCase().includes(term)
      );

      if (!term || !matches.length) {
        suggestions.style.display = "none";
        suggestions.innerHTML = "";
        return;
      }

      suggestions.innerHTML = matches.map(item => `
        <button
          type="button"
          class="outline-button"
          data-id="${item.id}"
          data-name="${esc(item.name)}"
          data-quantity="${item.quantity}"
          style="display:block;width:100%;margin-bottom:5px;"
        >
          ${esc(item.name)} – Bestand: ${item.quantity}
        </button>
      `).join("");

      suggestions.style.display = "block";

      suggestions.querySelectorAll("button").forEach(button => {
        button.onclick = () => {
          selected.value = button.dataset.id;
          search.value = button.dataset.name;
          suggestions.style.display = "none";

          $("selectedItemInfo").textContent =
            `Ausgewählt: ${button.dataset.name} · Bestand: ${button.dataset.quantity}`;
        };
      });
    };

    search.oninput = updateSuggestions;
    search.onfocus = updateSuggestions;
  }

  /* =======================================================
     EIN- UND AUSLAGERN
     ======================================================= */

  $("moveItem")?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!selected?.value) {
      return alert("Bitte ein vorhandenes Item auswählen.");
    }

    const quantity = Number($("moveQty")?.value);

    if (!Number.isInteger(quantity) || quantity < 1) {
      return alert("Bitte eine gültige Anzahl eingeben.");
    }

    try {
      await rpc("move_inventory_item", {
        item_id: selected.value,
        move_action: $("moveAction").value,
        move_quantity: quantity,
        move_note: $("moveNote").value
      });

      await renderStorage(content, prefix);
    } catch (error) {
      showError(error);
    }
  });

  /* =======================================================
     BESTAND MANUELL ÄNDERN
     ======================================================= */

  content.querySelectorAll(".change-storage-quantity").forEach(button => {
    button.onclick = async () => {
      const currentQuantity = Number(button.dataset.quantity);

      const entered = prompt(
        `Neuen Bestand für "${button.dataset.name}" eingeben.\n\n` +
        `Aktueller Bestand: ${currentQuantity}\n\n` +
        `Auch 0 ist erlaubt.`,
        String(currentQuantity)
      );

      if (entered === null) return;

      const quantity = Number(entered.trim());

      if (
        entered.trim() === "" ||
        !Number.isInteger(quantity) ||
        quantity < 0
      ) {
        return alert(
          "Bitte eine gültige ganze Zahl ab 0 eingeben."
        );
      }

      if (!confirmAction(
        `Bestand von "${button.dataset.name}" wirklich von ` +
        `${currentQuantity} auf ${quantity} ändern?`
      )) {
        return;
      }

      try {
        await rpc("move_inventory_item", {
          item_id: button.dataset.id,
          move_action: "set",
          move_quantity: quantity,
          move_note:
            `Bestand manuell geändert: ${currentQuantity} → ${quantity}`
        });

        await renderStorage(content, prefix);
      } catch (error) {
        showError(error);
      }
    };
  });

  /* =======================================================
     ITEM ENTFERNEN
     ======================================================= */

  content.querySelectorAll(".remove-storage-item").forEach(button => {
    button.onclick = async () => {
      if (!confirmAction(
        `"${button.dataset.name}" wirklich aus dem Lager entfernen?`
      )) {
        return;
      }

      try {
        await rpc("remove_inventory_item", {
          target_item: button.dataset.id
        });

        await renderStorage(content, prefix);
      } catch (error) {
        showError(error);
      }
    };
  });

  /* =======================================================
     EINZELNEN PROTOKOLLEINTRAG LÖSCHEN
     ======================================================= */

  content.querySelectorAll(".delete-storage-log").forEach(button => {
    button.onclick = async () => {
      if (!confirmAction(
        `Protokolleintrag für "${button.dataset.item}" löschen?`
      )) {
        return;
      }

      try {
        await rpc("delete_inventory_log", {
          p_log_id: button.dataset.id
        });

        await renderStorage(content, prefix);
      } catch (error) {
        showError(error);
      }
    };
  });

  /* =======================================================
     GESAMTEN LAGERVERLAUF LÖSCHEN
     ======================================================= */

  $("clearStorageLogs")?.addEventListener("click", async () => {
    const resetStock =
      $("resetStorageStock")?.checked || false;

    const confirmation = resetStock
      ? `Gesamten Verlauf von ${storageName} löschen und alle aktiven Bestände auf 0 setzen?`
      : `Gesamten Verlauf von ${storageName} löschen? Die Bestände bleiben unverändert.`;

    if (!confirmAction(confirmation)) return;

    try {
      await rpc("clear_inventory_history", {
        p_storage: prefix,
        p_reset_stock: resetStock
      });

      await renderStorage(content, prefix);
    } catch (error) {
      showError(error);
    }
  });
}/* =========================================================
   ADMIN – MITGLIEDER, RÄNGE, RECHTE UND AUFGABEN
   ========================================================= */

async function renderAdmin(content) {
  if (!isAdmin() && !can("permissions.grant")) {
    return noAccess(content);
  }

  const { data: members, error } = await db.from("profiles")
    .select("id,username,display_name,rank,role,active,created_at")
    .eq("active", true)
    .order("username");

  if (error) throw error;

  const mayGrant = isAdmin() || can("permissions.grant");
  const mayManageMembers =
    isAdmin() || can("members.manage") || can("members.rank.edit");
  const mayManageTasks = isAdmin() || can("members.tasks.edit");

  const section = (title, description, body) => `
    <details class="panel admin-collapsible">
      <summary class="admin-collapsible-summary">
        <span>
          <strong>${esc(title)}</strong>
          ${description
            ? `<small class="admin-collapsible-description">${esc(description)}</small>`
            : ""}
        </span>
        <span class="admin-chevron" aria-hidden="true">⌄</span>
      </summary>
      <div class="admin-collapsible-content">
        ${body}
      </div>
    </details>
  `;

  const permissionCategories = [...new Set(PERMISSIONS.map(item => item[2]))];

  content.innerHTML = `
    <style>
      .admin-collapsible {
        padding: 0 !important;
        overflow: hidden;
        margin-bottom: 14px;
      }

      .admin-collapsible-summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        padding: 18px 20px;
        cursor: pointer;
        list-style: none;
        user-select: none;
      }

      .admin-collapsible-summary::-webkit-details-marker {
        display: none;
      }

      .admin-collapsible-summary::marker {
        content: "";
      }

      .admin-collapsible-summary strong {
        display: block;
        color: #d4af37;
        font-size: 16px;
      }

      .admin-collapsible-description {
        display: block;
        margin-top: 5px;
        color: #aaa;
        font-size: 12px;
        font-weight: normal;
      }

      .admin-chevron {
        flex: 0 0 auto;
        color: #d4af37;
        font-size: 24px;
        line-height: 1;
        transition: transform .2s ease;
      }

      .admin-collapsible[open] .admin-chevron {
        transform: rotate(180deg);
      }

      .admin-collapsible[open] > .admin-collapsible-summary {
        border-bottom: 1px solid rgba(212,175,55,.25);
      }

      .admin-collapsible-summary:hover {
        background: rgba(212,175,55,.06);
      }

      .admin-collapsible-content {
        padding: 18px 20px;
      }

      .admin-collapsible-content > .panel:first-child {
        margin-top: 0;
      }

      .admin-collapsible-content > .panel:last-child {
        margin-bottom: 0;
      }

      .admin-collapsible-content .permission-category {
        padding: 12px;
        margin: 12px 0;
        border: 1px solid rgba(212,175,55,.18);
        border-radius: 9px;
      }

      .admin-collapsible-content .permission-category h3 {
        margin-top: 0;
        color: #d4af37;
      }

      .admin-collapsible-content .permission-override-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
      }

      .admin-collapsible-content .permission-override-row select {
        min-width: 210px;
      }

      @media (max-width: 650px) {
        .admin-collapsible-summary {
          padding: 15px;
        }

        .admin-collapsible-content {
          padding: 13px;
        }

        .admin-collapsible-content .permission-override-row {
          align-items: stretch;
          flex-direction: column;
        }

        .admin-collapsible-content .permission-override-row select {
          width: 100%;
        }
      }
    </style>

    ${mayManageMembers ? section(
      "Mitgliederverwaltung",
      "Mitgliederränge ändern und Mitglieder verwalten",
      `
        <p class="subtle">
          Hier werden Mitgliedsnamen und Ränge verwaltet.
          Ein Rangwechsel setzt individuelle Berechtigungsüberschreibungen zurück.
        </p>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Mitglied</th>
                <th>Rang</th>
                <th>Neuer Rang</th>
                <th>Aktion</th>
              </tr>
            </thead>
            <tbody>
              ${members.map(member => `
                <tr>
                  <td>${esc(memberLabel(member))}</td>
                  <td>${esc(rankLabel(member.rank))}</td>
                  <td>
                    <select class="member-rank-select" data-id="${member.id}">
                      <option value="">Kein Rang</option>
                      ${Object.entries(RANK_NAMES).map(([rank, name]) => `
                        <option value="${rank}" ${Number(member.rank) === Number(rank) ? "selected" : ""}>
                          ${rank} – ${esc(name)}
                        </option>
                      `).join("")}
                    </select>
                  </td>
                  <td>
                    <button class="gold-button small save-member-rank"
                      data-id="${member.id}"
                      data-name="${esc(member.display_name || memberLabel(member))}">
                      Rang speichern
                    </button>

                    ${can("members.remove") && member.role !== "founder_admin"
                      ? `<button class="outline-button small danger remove-member"
                          data-id="${member.id}" data-name="${esc(memberLabel(member))}">
                          Entfernen
                        </button>`
                      : ""}
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `
    ) : ""}

    ${mayGrant ? section(
      "Rangberechtigungen",
      "Standardrechte festlegen, die automatisch für einen Rang gelten",
      `
        <p class="subtle">
          Diese Rechte gelten automatisch für alle Mitglieder des jeweiligen Ranges.
          Individuelle Überschreibungen bleiben davon getrennt.
        </p>

        <label class="field">
          Rang auswählen
          <select id="rankPermissionSelect">
            ${Object.entries(RANK_NAMES).map(([rank, name]) => `
              <option value="${rank}">${rank} – ${esc(name)}</option>
            `).join("")}
          </select>
        </label>

        <div id="rankPermissionChecks" class="permission-list">
          Wird geladen…
        </div>

        <button class="gold-button" id="saveRankPermissions">
          Rangberechtigungen speichern
        </button>
      `
    ) : ""}

    ${mayGrant ? section(
      "Individuelle Mitgliederrechte",
      "Einzelne Rechte zusätzlich erlauben oder ausdrücklich verweigern",
      `
        <p class="subtle">
          Individuelle Rechte überschreiben die Standardrechte des Ranges.
          Du kannst Rechte erlauben, verweigern oder wieder auf den Rangstandard zurücksetzen.
        </p>

        <label class="field">
          Mitglied auswählen
          <select id="overrideMemberSelect">
            ${members.map(member => `
              <option value="${member.id}">
                ${esc(memberLabel(member))} – ${esc(rankLabel(member.rank))}
              </option>
            `).join("")}
          </select>
        </label>

        <div id="memberOverrideChecks" class="permission-list">
          Wird geladen…
        </div>
      `
    ) : ""}

    ${mayManageTasks ? section(
      "Aufgabenverwaltung",
      "Aufgabenkatalog erstellen, bearbeiten und löschen",
      `
        <form id="taskCreateForm">
          <label class="field">
            Aufgabenname
            <input id="newTaskTitle" maxlength="200" required>
          </label>

          <label class="field">
            Beschreibung
            <input id="newTaskDescription" maxlength="1000">
          </label>

          <button class="gold-button" type="submit">Aufgabe erstellen</button>
        </form>

        <div id="taskCatalog" style="margin-top:16px;">Wird geladen…</div>
      `
    ) : ""}

    ${mayManageTasks ? section(
      "Aufgaben zuweisen",
      "Aufgaben einzelnen Mitgliedern zuweisen und Fortschritt verwalten",
      `
        <form id="assignTaskForm">
          <label class="field">
            Aufgabe
            <select id="assignTaskSelect"></select>
          </label>

          <label class="field">
            Mitglied
            <select id="assignMemberSelect">
              ${members.map(member => `
                <option value="${member.id}">
                  ${esc(memberLabel(member))} – ${esc(rankLabel(member.rank))}
                </option>
              `).join("")}
            </select>
          </label>

          <button class="gold-button" type="submit">Aufgabe zuweisen</button>
        </form>

        <div id="assignedTasks" style="margin-top:16px;"></div>
      `
    ) : ""}

    ${can("registration.manage") || isAdmin() ? section(
      "Registrierung",
      "Registrierung für neue Mitglieder öffnen oder sperren",
      `
        <p class="subtle">
          Aktueller Status: <strong>${registrationOpen ? "offen" : "gesperrt"}</strong>
        </p>

        ${can("registration.manage")
          ? `<button id="toggleRegistration" class="gold-button">
              ${registrationOpen ? "Registrierung sperren" : "Registrierung öffnen"}
            </button>`
          : '<p class="subtle">Keine Berechtigung zum Ändern.</p>'
        }
      `
    ) : ""}

    ${profile.role === "founder_admin" ? section(
      "Admin-Verwaltung",
      "Zweiten Admin ernennen – der Gründer-Admin bleibt geschützt",
      `
        <p class="subtle">
          Der Gründer-Admin ist geschützt. Maximal zwei Admin-Konten.
        </p>

        <label class="field">
          Zweiten Admin ernennen
          <select id="secondAdmin">
            ${members.filter(member => member.id !== profile.id).map(member => `
              <option value="${member.id}">
                ${esc(memberLabel(member))} – ${esc(rankLabel(member.rank))}
              </option>
            `).join("")}
          </select>
        </label>

        <button class="gold-button" id="appointAdmin">
          Als zweiten Admin ernennen
        </button>
      `
    ) : ""}
  `;

  /* =======================================================
     MITGLIEDER UND RÄNGE
     ======================================================= */

  content.querySelectorAll(".save-member-rank").forEach(button => {
    button.onclick = async () => {
      const select = content.querySelector(
        `.member-rank-select[data-id="${button.dataset.id}"]`
      );

      if (!select) return;

      const rank = select.value === "" ? null : Number(select.value);

      if (rank !== null && (!Number.isInteger(rank) || rank < 1 || rank > 12)) {
        return alert("Ungültiger Rang.");
      }

      if (!confirmAction(
        rank === null
          ? "Mitglied wirklich auf keinen Rang setzen?"
          : `Rang wirklich auf ${rank} – ${getRankName(rank)} ändern? Individuelle Rechte werden zurückgesetzt.`
      )) return;

      try {
        await rpc("admin_update_member", {
          target_user: button.dataset.id,
          new_display_name: button.dataset.name,
          new_rank: rank
        });

        await renderAdmin(content);
      } catch (error) {
        showError(error);
      }
    };
  });

  content.querySelectorAll(".remove-member").forEach(button => {
    button.onclick = async () => {
      if (!confirmAction(
        `Mitglied "${button.dataset.name}" wirklich entfernen?`
      )) return;

      try {
        await rpc("remove_member", {
          target_user: button.dataset.id
        });

        await renderAdmin(content);
      } catch (error) {
        showError(error);
      }
    };
  });

  /* =======================================================
     RANGRECHTE LADEN UND SPEICHERN
     ======================================================= */

  const rankSelect = $("rankPermissionSelect");

  async function loadRankPermissions() {
    if (!rankSelect) return;

    const rank = Number(rankSelect.value);

    const permissions = await rpc("get_rank_permissions", {
      p_rank: rank
    });

    const current = new Set(normalizePermissionResult(permissions));
    const container = $("rankPermissionChecks");

    if (!container) return;

    container.innerHTML = permissionCategories.map(category => `
      <div class="permission-category">
        <h3>${esc(category)}</h3>

        ${PERMISSIONS.filter(item => item[2] === category).map(([key, label]) => `
          <label class="checkline">
            <input type="checkbox" value="${key}" ${current.has(key) ? "checked" : ""}>
            ${esc(label)}
          </label>
        `).join("")}
      </div>
    `).join("");
  }

  if (rankSelect) {
    rankSelect.onchange = () => {
      loadRankPermissions().catch(showError);
    };

    await loadRankPermissions();
  }

  $("saveRankPermissions")?.addEventListener("click", async () => {
    const rank = Number(rankSelect.value);

    const permissions = [
      ...$("rankPermissionChecks").querySelectorAll("input:checked")
    ].map(input => input.value);

    if (!permissions.includes("members.view")) {
      return alert("Mitglieder ansehen muss für jeden Rang aktiviert bleiben.");
    }

    if (!confirmAction(
      `Standardberechtigungen für Rang ${rank} – ${getRankName(rank)} speichern?`
    )) return;

    try {
      await rpc("set_rank_permissions", {
        p_rank: rank,
        p_permissions: permissions
      });

      alert("Rangberechtigungen gespeichert.");
      await loadRankPermissions();
    } catch (error) {
      showError(error);
    }
  });

  /* =======================================================
     INDIVIDUELLE MITGLIEDERRECHTE
     ======================================================= */

  const overrideSelect = $("overrideMemberSelect");

  async function loadMemberOverrides() {
    if (!overrideSelect) return;

    const target = overrideSelect.value;

    const overrides = await rpc("get_member_permission_overrides", {
      p_target_user: target
    });

    const overrideMap = new Map(
      (overrides || []).map(item => [item.permission, item.allowed])
    );

    const container = $("memberOverrideChecks");

    if (!container) return;

    container.innerHTML = permissionCategories.map(category => `
      <div class="permission-category">
        <h3>${esc(category)}</h3>

        ${PERMISSIONS.filter(item => item[2] === category).map(([key, label]) => {
          const value = overrideMap.has(key)
            ? overrideMap.get(key) === true ? "allow" : "deny"
            : "default";

          return `
            <div class="permission-override-row">
              <strong>${esc(label)}</strong>

              <select class="member-override-select" data-permission="${key}">
                <option value="default" ${value === "default" ? "selected" : ""}>
                  Rangstandard verwenden
                </option>
                <option value="allow" ${value === "allow" ? "selected" : ""}>
                  Individuell erlauben
                </option>
                <option value="deny" ${value === "deny" ? "selected" : ""}>
                  Individuell verweigern
                </option>
              </select>
            </div>
          `;
        }).join("")}
      </div>
    `).join("");

    container.querySelectorAll(".member-override-select").forEach(select => {
      select.onchange = async () => {
        const allowed = select.value === "default"
          ? null
          : select.value === "allow";

        try {
          await rpc("set_member_permission_override", {
            p_target_user: target,
            p_permission: select.dataset.permission,
            p_allowed: allowed
          });
        } catch (error) {
          showError(error);
          await loadMemberOverrides();
        }
      };
    });
  }

  if (overrideSelect) {
    overrideSelect.onchange = () => {
      loadMemberOverrides().catch(showError);
    };

    await loadMemberOverrides();
  }

  /* =======================================================
     AUFGABENVERWALTUNG UND ZUWEISUNGEN
     ======================================================= */

  let taskCatalog = [];

  async function loadTaskManagement() {
    taskCatalog = await rpc("get_task_catalog");

    const catalog = $("taskCatalog");
    const taskSelect = $("assignTaskSelect");

    if (taskSelect) {
      taskSelect.innerHTML = taskCatalog.map(task => `
        <option value="${task.id}">${esc(task.title)}</option>
      `).join("");
    }

    if (catalog) {
      catalog.innerHTML = taskCatalog.length
        ? taskCatalog.map(task => `
            <div class="task-entry">
              <strong>${esc(task.title)}</strong>

              ${task.description
                ? `<div class="subtle">${esc(task.description)}</div>`
                : ""}

              <div class="button-row">
                <button class="outline-button small edit-catalog-task"
                  data-id="${task.id}"
                  data-title="${esc(task.title)}"
                  data-description="${esc(task.description || "")}">
                  Bearbeiten
                </button>

                <button class="outline-button small danger delete-catalog-task"
                  data-id="${task.id}"
                  data-title="${esc(task.title)}">
                  Löschen
                </button>
              </div>
            </div>
          `).join("")
        : '<p class="subtle">Noch keine Aufgaben angelegt.</p>';

      catalog.querySelectorAll(".edit-catalog-task").forEach(button => {
        button.onclick = async () => {
          const title = prompt("Aufgabenname:", button.dataset.title);
          if (title === null || !title.trim()) return;

          const description = prompt(
            "Beschreibung:",
            button.dataset.description
          );

          if (description === null) return;

          try {
            await rpc("update_catalog_task", {
              p_task_id: button.dataset.id,
              p_title: title.trim(),
              p_description: description.trim()
            });

            await loadTaskManagement();
          } catch (error) {
            showError(error);
          }
        };
      });

      catalog.querySelectorAll(".delete-catalog-task").forEach(button => {
        button.onclick = async () => {
          if (!confirmAction(
            `Aufgabe "${button.dataset.title}" löschen? Zugehörige Zuweisungen werden ebenfalls entfernt.`
          )) return;

          try {
            await rpc("delete_catalog_task", {
              p_task_id: button.dataset.id
            });

            await loadTaskManagement();
          } catch (error) {
            showError(error);
          }
        };
      });
    }

    const assignments = await rpc("get_member_task_assignments");
    const assignedContainer = $("assignedTasks");

    if (assignedContainer) {
      assignedContainer.innerHTML = assignments.length
        ? assignments.map(item => {
            const member = members.find(person => person.id === item.user_id);

            return `
              <div class="task-entry">
                <strong>${esc(member ? memberLabel(member) : "Unbekannt")}</strong>
                <div>${esc(item.title)}</div>

                <div class="subtle">
                  ${item.completed ? "Erledigt" : "Offen"}
                </div>

                <button class="outline-button small toggle-task-completed"
                  data-id="${item.assignment_id}"
                  data-completed="${item.completed}">
                  ${item.completed ? "Als offen markieren" : "Als erledigt markieren"}
                </button>

                <button class="outline-button small danger remove-task-assignment"
                  data-id="${item.assignment_id}">
                  Zuweisung entfernen
                </button>
              </div>
            `;
          }).join("")
        : '<p class="subtle">Noch keine Aufgaben zugewiesen.</p>';

      assignedContainer.querySelectorAll(".toggle-task-completed").forEach(button => {
        button.onclick = async () => {
          try {
            await rpc("set_member_task_completed", {
              p_assignment_id: button.dataset.id,
              p_completed: button.dataset.completed !== "true"
            });

            await loadTaskManagement();
          } catch (error) {
            showError(error);
          }
        };
      });

      assignedContainer.querySelectorAll(".remove-task-assignment").forEach(button => {
        button.onclick = async () => {
          if (!confirmAction("Diese Aufgaben-Zuweisung entfernen?")) return;

          try {
            await rpc("remove_member_task_assignment", {
              p_assignment_id: button.dataset.id
            });

            await loadTaskManagement();
          } catch (error) {
            showError(error);
          }
        };
      });
    }
  }

  $("taskCreateForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const title = $("newTaskTitle").value.trim();
    const description = $("newTaskDescription").value.trim();

    if (!title) return alert("Bitte einen Aufgabennamen eingeben.");

    try {
      await rpc("create_catalog_task", {
        p_title: title,
        p_description: description
      });

      $("newTaskTitle").value = "";
      $("newTaskDescription").value = "";

      await loadTaskManagement();
    } catch (error) {
      showError(error);
    }
  });

  $("assignTaskForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const taskId = $("assignTaskSelect")?.value;
    const userId = $("assignMemberSelect")?.value;

    if (!taskId || !userId) {
      return alert("Bitte Aufgabe und Mitglied auswählen.");
    }

    try {
      await rpc("assign_catalog_task", {
        p_task_id: taskId,
        p_user_id: userId
      });

      await loadTaskManagement();
      alert("Aufgabe wurde zugewiesen.");
    } catch (error) {
      showError(error);
    }
  });

  if (mayManageTasks) {
    await loadTaskManagement();
  }

  /* =======================================================
     REGISTRIERUNG
     ======================================================= */

  $("toggleRegistration")?.addEventListener("click", async () => {
    try {
      registrationOpen = await rpc("set_registration_open", {
        new_open: !registrationOpen
      });

      await renderAdmin(content);
    } catch (error) {
      showError(error);
    }
  });

  /* =======================================================
     ZWEITEN ADMIN ERNENNEN
     ======================================================= */

  $("appointAdmin")?.addEventListener("click", async () => {
    const target = $("secondAdmin")?.value;

    if (!target) return alert("Bitte ein Mitglied auswählen.");

    if (!confirmAction("Dieses Mitglied zum zweiten Admin ernennen?")) return;

    try {
      await rpc("appoint_second_admin", {
        target_user: target
      });

      alert("Zweiter Admin ernannt.");
      await boot();
    } catch (error) {
      showError(error);
    }
  });
}/* =========================================================
   ABGABEN – QUOTEN UND VERLAUF
   ========================================================= */

async function renderCollection(content) {
  const permissions = [
    "collection.view",
    "collection.edit",
    "collection.event.delete",
    "collection.history.clear",
    "collection.quote.reset"
  ];

  if (!permissions.some(can)) return noAccess(content);

  const mayEdit = can("collection.edit");
  const mayDelete = can("collection.event.delete");
  const mayClear = can("collection.history.clear");
  const mayReset = can("collection.quote.reset");

  const [
    membersResult,
    eventsResult,
    participantsResult,
    resetsResult
  ] = await Promise.all([
    db.from("profiles")
      .select("id,username,display_name,rank,created_at")
      .eq("active", true)
      .order("username"),

    db.from("collection_events")
      .select("id,item_name,quantity,created_by,created_at")
      .order("created_at", { ascending: false }),

    db.from("collection_participants")
      .select("id,event_id,user_id"),

    rpc("get_collection_quota_resets")
  ]);

  if (membersResult.error) throw membersResult.error;
  if (eventsResult.error) throw eventsResult.error;
  if (participantsResult.error) throw participantsResult.error;

  const members = membersResult.data || [];
  const events = eventsResult.data || [];
  const participants = participantsResult.data || [];
  const resets = resetsResult || [];

  const resetByMember = new Map(
    resets.map(item => [
      item.user_id,
      new Date(item.reset_at).getTime()
    ])
  );

  const memberById = new Map(
    members.map(member => [member.id, member])
  );

  const participantsByEvent = new Map();

  participants.forEach(item => {
    if (!participantsByEvent.has(item.event_id)) {
      participantsByEvent.set(item.event_id, []);
    }

    participantsByEvent.get(item.event_id).push(item.user_id);
  });

  /* =======================================================
     QUOTEN BERECHNEN
     ======================================================= */

  const quotaByMember = new Map();

  members.forEach(member => {
    const joinedAt = member.created_at
      ? new Date(member.created_at).getTime()
      : 0;

    const resetAt = resetByMember.get(member.id) || 0;

    const eligibleFrom = Math.max(joinedAt, resetAt);

    const eligibleEvents = events.filter(event => {
      const time = new Date(event.created_at).getTime();

      return Number.isFinite(time) && time >= eligibleFrom;
    });

    const ownAbgaben = eligibleEvents.filter(event => {
      const ids = participantsByEvent.get(event.id) || [];
      return ids.includes(member.id);
    }).length;

    const totalEvents = eligibleEvents.length;

    const percentage = totalEvents
      ? ownAbgaben / totalEvents * 100
      : 0;

    quotaByMember.set(member.id, {
      ownAbgaben,
      totalEvents,
      percentage
    });
  });

  const memberName = id => {
    const member = memberById.get(id);

    return member
      ? memberLabel(member)
      : "Unbekanntes Mitglied";
  };

  /* =======================================================
     ANZEIGE
     ======================================================= */

  content.innerHTML = `
    ${mayEdit ? `
      <section class="panel">
        <h2>Neue Abgabe eintragen</h2>

        <form id="collectionForm">

          <label class="field">
            Was wurde abgegeben?
            <input
              id="collectionItem"
              type="text"
              maxlength="120"
              required
              placeholder="z. B. Metall, Holz, Material">
          </label>

          <label class="field">
            Menge
            <input
              id="collectionQuantity"
              type="number"
              min="1"
              step="1"
              required>
          </label>

          <div class="field">
            <strong>Mitglieder auswählen</strong>

            <div class="button-row" style="margin:10px 0;">
              <button
                type="button"
                class="outline-button small"
                id="collectionSelectAll">
                Alle auswählen
              </button>

              <button
                type="button"
                class="outline-button small"
                id="collectionSelectNone">
                Auswahl aufheben
              </button>
            </div>

            <div
              class="collection-member-list"
              id="collectionMemberList">

              ${members.map(member => `
                <label class="checkline">
                  <input
                    type="checkbox"
                    name="collectionMember"
                    value="${member.id}">

                  ${esc(memberLabel(member))}
                  – ${esc(rankLabel(member.rank))}
                </label>
              `).join("")}

            </div>
          </div>

          <p class="subtle">
            Die Abgabe wird für jedes ausgewählte Mitglied eingetragen.
          </p>

          <button
            type="submit"
            class="gold-button"
            id="saveCollection">
            Abgabe speichern
          </button>

          <p id="collectionMessage" class="subtle"></p>
        </form>
      </section>
    ` : ""}

    <section class="panel">

      <div class="toolbar" style="justify-content:space-between;">

        <div>
          <h2>Abgabequoten</h2>

          <p class="subtle">
            Eigene Abgaben geteilt durch alle Abgabeereignisse
            seit Beitritt beziehungsweise letztem Quoten-Reset.
          </p>
        </div>

        <div class="button-row">

          ${mayReset
            ? `<button
                class="outline-button danger"
                id="resetCollectionQuotes">
                Quoten zurücksetzen
              </button>`
            : ""}

          ${mayClear
            ? `<button
                class="outline-button danger"
                id="clearCollectionHistory">
                Gesamten Verlauf löschen
              </button>`
            : ""}

        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Mitglied</th>
              <th>Eigene Abgaben</th>
              <th>Abgaben seit Beginn</th>
              <th>Quote</th>
            </tr>
          </thead>

          <tbody>
            ${members.map(member => {
              const quota = quotaByMember.get(member.id);

              return `
                <tr>
                  <td>${esc(memberLabel(member))}</td>

                  <td>${quota.ownAbgaben}</td>

                  <td>${quota.totalEvents}</td>

                  <td>
                    <strong>
                      ${quota.percentage.toLocaleString("de-DE", {
                        maximumFractionDigits: 1
                      })} %
                    </strong>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <h2>Abgabeverlauf</h2>

      <p class="subtle">
        Die neuesten Einträge stehen oben.
      </p>

      ${events.map(event => {
        const ids = participantsByEvent.get(event.id) || [];

        return `
          <article class="collection-history-item">

            <div class="row-between">
              <h3>${esc(event.item_name)}</h3>

              <strong>
                ${Number(event.quantity).toLocaleString("de-DE")} Stück
              </strong>
            </div>

            <p class="subtle">
              ${formatDateTime(event.created_at)}
              · Eingetragen von:
              ${esc(memberName(event.created_by))}
            </p>

            <p>
              <strong>Abgaben (${ids.length}):</strong>

              ${ids.length
                ? ids.map(id => esc(memberName(id))).join(", ")
                : "Keine Angaben"}
            </p>

            ${mayDelete
              ? `<button
                  class="outline-button small danger delete-collection-event"
                  data-id="${event.id}"
                  data-item="${esc(event.item_name)}">
                  Diese Abgabe löschen
                </button>`
              : ""}

          </article>
        `;
      }).join("") || `
        <p class="subtle">
          Bisher wurden keine Abgaben eingetragen.
        </p>
      `}
    </section>
  `;

  /* =======================================================
     ALLE MITGLIEDER AUSWÄHLEN
     ======================================================= */

  $("collectionSelectAll")?.addEventListener("click", () => {
    content.querySelectorAll('input[name="collectionMember"]')
      .forEach(input => input.checked = true);
  });

  $("collectionSelectNone")?.addEventListener("click", () => {
    content.querySelectorAll('input[name="collectionMember"]')
      .forEach(input => input.checked = false);
  });

  /* =======================================================
     EINZELNE ABGABE LÖSCHEN
     ======================================================= */

  content.querySelectorAll(".delete-collection-event").forEach(button => {
    button.onclick = async () => {
      if (!confirmAction(
        `Abgabe "${button.dataset.item}" wirklich löschen?`
      )) return;

      try {
        await rpc("delete_collection_event", {
          target_event: button.dataset.id
        });

        await renderCollection(content);
      } catch (error) {
        showError(error);
      }
    };
  });

  /* =======================================================
     GESAMTEN ABGABEVERLAUF LÖSCHEN
     ======================================================= */

  $("clearCollectionHistory")?.addEventListener("click", async () => {
    if (!confirmAction(
      "Den gesamten Abgabeverlauf einschließlich aller zugehörigen Einträge löschen?"
    )) return;

    try {
      await rpc("clear_collection_history");

      alert("Der Abgabeverlauf wurde gelöscht.");

      await renderCollection(content);
    } catch (error) {
      showError(error);
    }
  });

  /* =======================================================
     QUOTEN ZURÜCKSETZEN
     ======================================================= */

  $("resetCollectionQuotes")?.addEventListener("click", async () => {
    if (!confirmAction(
      "Die Quoten aller aktiven Mitglieder auf 0 % zurücksetzen?\n\n" +
      "Die bisherige Abgabenhistorie bleibt erhalten. " +
      "Ab jetzt beginnt die neue Berechnungsperiode."
    )) return;

    try {
      await rpc("reset_collection_quotes");

      alert(
        "Die Quoten wurden zurückgesetzt. " +
        "Die Abgabenhistorie bleibt erhalten."
      );

      await renderCollection(content);
    } catch (error) {
      showError(error);
    }
  });

  /* =======================================================
     NEUE ABGABE SPEICHERN
     ======================================================= */

  $("collectionForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const itemName = $("collectionItem")?.value.trim();

    const quantity = Number(
      $("collectionQuantity")?.value
    );

    const memberIds = [
      ...content.querySelectorAll(
        'input[name="collectionMember"]:checked'
      )
    ].map(input => input.value);

    if (!itemName) {
      return alert("Bitte eingeben, was abgegeben wurde.");
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      return alert("Bitte eine gültige Menge eingeben.");
    }

    if (!memberIds.length) {
      return alert("Bitte mindestens ein Mitglied auswählen.");
    }

    const button = $("saveCollection");
    const message = $("collectionMessage");

    try {
      if (button) button.disabled = true;

      if (message) {
        message.textContent = "Abgabe wird gespeichert…";
      }

      await rpc("create_collection_event", {
        p_item_name: itemName,
        p_quantity: quantity,
        p_member_ids: memberIds
      });

      await renderCollection(content);

      msg("Abgabe erfolgreich gespeichert.");

    } catch (error) {
      if (message) {
        message.textContent = error.message;
      }

      if (button) {
        button.disabled = false;
      }
    }
  });
}async function renderProtocols(content) {
  const mayView = can("protocols.view");
  const mayCreate = can("protocols.create");
  const mayEdit = can("protocols.edit");
  const mayDelete = can("protocols.delete");

  if (!mayView && !mayCreate && !mayEdit && !mayDelete) {
    return noAccess(content);
  }

  let protocols = [];
  const canRead = mayView || mayEdit || mayDelete;

  if (canRead) {
    const { data, error } = await db
      .from("protocols")
      .select(`
        id,
        title,
        content,
        created_by,
        created_at,
        updated_by,
        updated_at,
        created_by_name,
        updated_by_name
      `)
      .order("created_at", { ascending: false });

    if (error) throw error;
    protocols = data || [];
  }

  function showList() {
    content.innerHTML = `
      <div class="section-header">
        <h2>Protokolle</h2>
      </div>

      ${
        mayCreate
          ? `
            <div class="card">
              <h3>Neues Protokoll erstellen</h3>

              <form id="protocol-create-form">
                <label for="protocol-new-title">Titel</label>
                <input
                  id="protocol-new-title"
                  type="text"
                  maxlength="150"
                  required
                  placeholder="Titel des Protokolls"
                >

                <label for="protocol-new-content">Inhalt</label>
                <textarea
                  id="protocol-new-content"
                  rows="10"
                  required
                  placeholder="Protokolltext eingeben..."
                ></textarea>

                <button type="submit">
                  Protokoll erstellen
                </button>
              </form>
            </div>
          `
          : ""
      }

      ${
        canRead
          ? `
            <div class="card">
              <h3>Gespeicherte Protokolle</h3>

              ${
                protocols.length
                  ? `
                    <div class="protocol-list">
                      ${protocols.map(protocol => `
                        <div class="protocol-entry">
                          <div>
                            <strong>${escapeHtml(protocol.title)}</strong>
                            <small>
                              Erstellt:
                              ${formatDateTime(protocol.created_at)}
                            </small>
                            ${
                              protocol.updated_at
                                ? `
                                  <small>
                                    Zuletzt geändert:
                                    ${formatDateTime(protocol.updated_at)}
                                  </small>
                                `
                                : ""
                            }
                          </div>

                          <button
                            type="button"
                            class="secondary"
                            data-open-protocol="${protocol.id}"
                          >
                            Öffnen
                          </button>
                        </div>
                      `).join("")}
                    </div>
                  `
                  : `<p>Noch keine Protokolle vorhanden.</p>`
              }
            </div>
          `
          : `
            <div class="card">
              <p>
                Du darfst Protokolle erstellen, hast aber keine
                Berechtigung, gespeicherte Protokolle anzusehen.
              </p>
            </div>
          `
      }
    `;

    const createForm = content.querySelector("#protocol-create-form");

    if (createForm) {
      createForm.addEventListener("submit", async event => {
        event.preventDefault();

        const title = content
          .querySelector("#protocol-new-title")
          .value.trim();

        const text = content
          .querySelector("#protocol-new-content")
          .value.trim();

        if (!title || !text) {
          alert("Bitte Titel und Inhalt eingeben.");
          return;
        }

        const button = createForm.querySelector('button[type="submit"]');
        button.disabled = true;
        button.textContent = "Wird gespeichert...";

        try {
          const { error } = await db.rpc("create_protocol", {
            p_title: title,
            p_content: text
          });

          if (error) throw error;

          alert("Protokoll wurde erstellt.");
          await reloadProtocols();
          showList();
        } catch (error) {
          console.error(error);
          alert(error.message || "Das Protokoll konnte nicht erstellt werden.");
          button.disabled = false;
          button.textContent = "Protokoll erstellen";
        }
      });
    }

    content.querySelectorAll("[data-open-protocol]").forEach(button => {
      button.addEventListener("click", () => {
        const protocol = protocols.find(
          item => item.id === button.dataset.openProtocol
        );

        if (protocol) showDetail(protocol);
      });
    });
  }

  async function reloadProtocols() {
    if (!canRead) return;

    const { data, error } = await db
      .from("protocols")
      .select(`
        id,
        title,
        content,
        created_by,
        created_at,
        updated_by,
        updated_at,
        created_by_name,
        updated_by_name
      `)
      .order("created_at", { ascending: false });

    if (error) throw error;
    protocols = data || [];
  }

  function showDetail(protocol) {
    content.innerHTML = `
      <div class="section-header">
        <h2>${escapeHtml(protocol.title)}</h2>
      </div>

      <div class="card">
        <div class="protocol-meta">
          <small>
            Erstellt am:
            ${formatDateTime(protocol.created_at)}
          </small>

          ${
            protocol.created_by_name
              ? `
                <small>
                  Erstellt von:
                  ${escapeHtml(protocol.created_by_name)}
                </small>
              `
              : ""
          }

          ${
            protocol.updated_at
              ? `
                <small>
                  Zuletzt geändert:
                  ${formatDateTime(protocol.updated_at)}
                </small>
              `
              : ""
          }

          ${
            protocol.updated_by_name
              ? `
                <small>
                  Geändert von:
                  ${escapeHtml(protocol.updated_by_name)}
                </small>
              `
              : ""
          }
        </div>

        <div
          class="protocol-content"
          style="
            white-space: pre-wrap;
            overflow-wrap: anywhere;
            max-height: 70vh;
            overflow-y: auto;
            padding: 15px;
            margin-top: 15px;
            background: #111;
            border-radius: 8px;
          "
        >${escapeHtml(protocol.content || "")}</div>

        <div class="button-row" style="margin-top: 20px;">
          <button
            type="button"
            class="secondary"
            id="protocol-back"
          >
            Zurück zur Übersicht
          </button>

          ${
            mayEdit
              ? `
                <button
                  type="button"
                  id="protocol-edit"
                >
                  Bearbeiten
                </button>
              `
              : ""
          }

          ${
            mayDelete
              ? `
                <button
                  type="button"
                  class="danger"
                  id="protocol-delete"
                >
                  Protokoll löschen
                </button>
              `
              : ""
          }
        </div>
      </div>
    `;

    content.querySelector("#protocol-back").addEventListener("click", showList);

    const editButton = content.querySelector("#protocol-edit");

    if (editButton) {
      editButton.addEventListener("click", () => showEditor(protocol));
    }

    const deleteButton = content.querySelector("#protocol-delete");

    if (deleteButton) {
      deleteButton.addEventListener("click", async () => {
        if (!confirm(
          `Möchtest du das Protokoll "${protocol.title}" wirklich löschen?`
        )) {
          return;
        }

        deleteButton.disabled = true;

        try {
          const { error } = await db.rpc("delete_protocol", {
            target_protocol: protocol.id
          });

          if (error) throw error;

          alert("Protokoll wurde gelöscht.");
          await reloadProtocols();
          showList();
        } catch (error) {
          console.error(error);
          alert(error.message || "Das Protokoll konnte nicht gelöscht werden.");
          deleteButton.disabled = false;
        }
      });
    }
  }

  function showEditor(protocol) {
    content.innerHTML = `
      <div class="section-header">
        <h2>Protokoll bearbeiten</h2>
      </div>

      <div class="card">
        <form id="protocol-edit-form">
          <label for="protocol-edit-title">Titel</label>

          <input
            id="protocol-edit-title"
            type="text"
            maxlength="150"
            required
            value="${escapeHtml(protocol.title)}"
          >

          <label for="protocol-edit-content">Inhalt</label>

          <textarea
            id="protocol-edit-content"
            rows="16"
            required
          >${escapeHtml(protocol.content || "")}</textarea>

          <div class="button-row">
            <button type="submit">
              Änderungen speichern
            </button>

            <button
              type="button"
              class="secondary"
              id="protocol-edit-cancel"
            >
              Abbrechen
            </button>
          </div>
        </form>
      </div>
    `;

    content
      .querySelector("#protocol-edit-cancel")
      .addEventListener("click", () => showDetail(protocol));

    content
      .querySelector("#protocol-edit-form")
      .addEventListener("submit", async event => {
        event.preventDefault();

        const title = content
          .querySelector("#protocol-edit-title")
          .value.trim();

        const text = content
          .querySelector("#protocol-edit-content")
          .value.trim();

        if (!title || !text) {
          alert("Bitte Titel und Inhalt eingeben.");
          return;
        }

        const button = event.currentTarget.querySelector(
          'button[type="submit"]'
        );

        button.disabled = true;
        button.textContent = "Wird gespeichert...";

        try {
          const { error } = await db.rpc("update_protocol", {
            target_protocol: protocol.id,
            p_title: title,
            p_content: text
          });

          if (error) throw error;

          alert("Protokoll wurde aktualisiert.");

          await reloadProtocols();

          const updated = protocols.find(
            item => item.id === protocol.id
          );

          if (updated) {
            showDetail(updated);
          } else {
            showList();
          }
        } catch (error) {
          console.error(error);
          alert(error.message || "Änderungen konnten nicht gespeichert werden.");
          button.disabled = false;
          button.textContent = "Änderungen speichern";
        }
      });
  }

  showList();
}/* =========================================================
   RIVIERA – APP STARTEN
   ========================================================= */

init();
