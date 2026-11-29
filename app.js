/* RIVIERA – Frontend */

const $ = (id) => document.getElementById(id);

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

function getRankName(rank) {
  return RANK_NAMES[Number(rank)] || `Rang ${rank}`;
}

const PERMISSIONS = [
  ["members.view", "Mitglieder ansehen"],
  ["members.manage", "Mitglieder hinzufügen/bearbeiten"],
  ["members.rank.edit", "Mitgliederränge bearbeiten"],
  ["members.tasks.view", "Aufgaben ansehen"],
  ["members.tasks.edit", "Aufgaben zuweisen/bearbeiten"],
  ["members.remove", "Mitglieder entfernen"],

  ["attendance.view", "Anwesenheit ansehen"],
  ["attendance.edit", "Anwesenheit bearbeiten"],

  ["weekly_submission.view", "Wochenabgabe ansehen"],
  ["weekly_submission.edit", "Wochenabgabe erstellen/bearbeiten"],
  ["weekly_submission.status", "Wochenabgabe-Status ändern"],
  ["weekly_submission.delete", "Einzelne Wochenabgaben löschen"],
  ["weekly_submission.history.clear", "Gesamten Wochenabgabe-Verlauf löschen"],

  ["main_storage.view", "Hauptlager ansehen"],
  ["main_storage.items", "Hauptlager: Items hinzufügen"],
  ["main_storage.move", "Hauptlager: Ein-/Auslagern"],
  ["main_storage.items.remove", "Hauptlager: Items entfernen"],
  ["main_storage.logs.delete", "Hauptlager: Protokolleinträge löschen"],
  ["main_storage.logs.clear", "Hauptlager: gesamten Verlauf löschen"],

  ["leader_storage.view", "Leaderlager ansehen"],
  ["leader_storage.items", "Leaderlager: Items hinzufügen"],
  ["leader_storage.move", "Leaderlager: Ein-/Auslagern"],
  ["leader_storage.items.remove", "Leaderlager: Items entfernen"],
  ["leader_storage.logs.delete", "Leaderlager: Protokolleinträge löschen"],
  ["leader_storage.logs.clear", "Leaderlager: gesamten Verlauf löschen"],

  ["weapon_storage.view", "Waffenlager ansehen"],
  ["weapon_storage.items", "Waffenlager: Items hinzufügen"],
  ["weapon_storage.move", "Waffenlager: Ein-/Auslagern"],
  ["weapon_storage.items.remove", "Waffenlager: Items entfernen"],
  ["weapon_storage.logs.delete", "Waffenlager: Protokolleinträge löschen"],
  ["weapon_storage.logs.clear", "Waffenlager: gesamten Verlauf löschen"],

  ["permissions.grant", "Anderen Rechte vergeben"],
  ["registration.manage", "Registrierung öffnen/sperren"],

  ["collection.view", "Aktives Sammeln ansehen"],
  ["collection.edit", "Aktives Sammeln erstellen/bearbeiten"],
  ["collection.event.delete", "Einzelne Sammelaktionen löschen"],
  ["collection.history.clear", "Gesamten Sammelverlauf löschen"],
  ["collection.quote.reset", "Abgabequoten zurücksetzen"]
];

let db;
let session;
let profile;
let page = "members";
let authMode = "login";
let registrationOpen = true;
let bootInProgress = false;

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

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function dateKey(d) {
  return d.toISOString().slice(0, 10);
}

function formatDate(value) {
  if (!value) return "–";
  return new Date(value + "T12:00:00").toLocaleDateString("de-DE");
}

function can(p) {
  return !!profile &&
    (
      profile.role === "founder_admin" ||
      profile.role === "admin" ||
      profile.permissions?.includes(p)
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

/* PROFIL LADEN */
async function loadProfile() {
  const { data, error } = await db.from("profiles")
    .select("id,email,username,display_name,rank,role,active,created_at")
    .eq("id", session.user.id)
    .single();

  if (error) throw error;
  profile = data;

  const { data: perms, error: permissionError } =
    await db.from("member_permissions")
      .select("permission")
      .eq("user_id", profile.id);

  if (permissionError) throw permissionError;
  profile.permissions = (perms || []).map(x => x.permission);
}

/* START */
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

  db = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);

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
  const logoutButton = $("logout");

  if (!authForm) {
    msg("Das Anmeldeformular wurde nicht gefunden.", "authMessage");
    return;
  }

  authForm.onsubmit = authSubmit;

  if (logoutButton) {
    logoutButton.onclick = async () => {
      await db.auth.signOut();
    };
  }

  document.querySelectorAll("[data-page]").forEach(button => {
    button.onclick = () => showPage(button.dataset.page);
  });

  db.auth.onAuthStateChange((_event, newSession) => {
    session = newSession;
    setTimeout(() => boot(), 0);
  });

  await boot();
}

/* ANMELDEN / REGISTRIEREN */
function setAuthMode(mode) {
  authMode = mode;

  document.querySelectorAll("[data-auth-tab]").forEach(button => {
    button.classList.toggle("active", button.dataset.authTab === mode);
  });

  const submitButton = $("authSubmit");
  const passwordField = $("password");

  if (submitButton) submitButton.textContent = mode === "login" ? "Anmelden" : "Registrieren";
  if (passwordField) passwordField.autocomplete = mode === "login" ? "current-password" : "new-password";
  msg("", "authMessage");
}

async function authSubmit(e) {
  e.preventDefault();

  const usernameField = $("username");
  const passwordField = $("password");
  const messageField = $("authMessage");

  if (!usernameField || !passwordField || !messageField) {
    msg("Anmeldefelder fehlen. Bitte prüfe die index.html.", "authMessage");
    return;
  }

  messageField.textContent = "Bitte warten…";

  try {
    const username = usernameField.value.trim();
    const password = passwordField.value;

    if (!username) throw new Error("Bitte deinen Benutzernamen eingeben.");
    if (!password) throw new Error("Bitte dein Passwort eingeben.");

    const internalEmail = usernameToInternalEmail(username);

    if (authMode === "signup") {
      const { data, error } = await db.auth.signUp({
        email: internalEmail,
        password,
        options: { data: { username, display_name: username } }
      });

      if (error) throw error;

      if (data.session) {
        session = data.session;
        await boot();
      } else {
        messageField.textContent = "Registrierung angelegt. Bitte prüfe die Supabase-Einstellungen.";
      }
    } else {
      const { data, error } = await db.auth.signInWithPassword({
        email: internalEmail,
        password
      });

      if (error) throw error;
      if (!data.session) throw new Error("Anmeldung erfolgreich, aber keine Sitzung erhalten.");

      session = data.session;
      messageField.textContent = "";
      await boot();
    }
  } catch (error) {
    messageField.textContent = error.message || "Ein Fehler ist aufgetreten.";
  }
}

/* NACH DEM LOGIN */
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
    if (!profile || !profile.active) throw new Error("Dieses Konto ist deaktiviert.");

    $("authView")?.classList.add("hidden");
    $("appView")?.classList.remove("hidden");

    if ($("currentUser")) {
      $("currentUser").textContent = profile.username || profile.display_name || "Mitglied";
    }

    if ($("rolePill")) {
      $("rolePill").textContent =
        profile.role === "founder_admin" ? "Gründer-Admin" :
        profile.role === "admin" ? "Admin" :
        getRankName(profile.rank);
    }

    if ($("adminNav")) {
      $("adminNav").classList.toggle(
        "hidden",
        !(profile.role === "founder_admin" || profile.role === "admin" || can("permissions.grant"))
      );
    }

    if ($("collectionNav")) {
      $("collectionNav").classList.toggle(
        "hidden",
        !(can("collection.view") || can("collection.edit") ||
          can("collection.event.delete") || can("collection.history.clear") ||
          can("collection.quote.reset"))
      );
    }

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
}

async function loadRegistrationState() {
  try {
    registrationOpen = await rpc("get_registration_open");
  } catch (_error) {
    registrationOpen = true;
  }
}

/* SEITENNAVIGATION */
function showPage(p) {
  page = p;

  document.querySelectorAll("[data-page]").forEach(button => {
    button.classList.toggle("active", button.dataset.page === p);
  });

  const titles = {
    members: "Mitglieder",
    attendance: "Anwesenheitsliste",
    "weekly-submission": "Wochenabgabe",
    "main-storage": "Hauptlager",
    "leader-storage": "Leaderlager",
    "weapon-storage": "Waffenlager",
    admin: "Admin & Rechte",
    collection: "Aktives Sammeln"
  };

  if ($("pageTitle")) $("pageTitle").textContent = titles[p] || "RIVIERA";

  renderPage().catch(error => {
    console.error(error);
    msg(error.message);
  });
}

async function renderPage() {
  const content = $("pageContent");
  if (!content) throw new Error("Der Seitenbereich wurde nicht gefunden.");

  content.innerHTML = "";
  msg("");

  if (page === "members") return renderMembers(content);
  if (page === "attendance") return renderAttendance(content);
  if (page === "weekly-submission") return renderWeeklySubmission(content);
  if (page.endsWith("storage")) return renderStorage(content, page.replace("-", "_"));
  if (page === "admin") return renderAdmin(content);
  if (page === "collection") return renderCollection(content);
}

function noAccess(content) {
  content.innerHTML = '<div class="panel">Du hast für diesen Bereich keine Berechtigung.</div>';
}

/* MITGLIEDER UND AUFGABEN */
async function renderMembers(content) {
  const mayViewMembers = can("members.view") || can("members.manage") ||
    can("members.rank.edit") || can("members.tasks.view") || can("members.tasks.edit");

  if (!mayViewMembers) return noAccess(content);

  const { data: members, error } = await db.from("profiles")
    .select("id,username,display_name,rank,role,active")
    .eq("active", true)
    .order("rank", { ascending: false });
  if (error) throw error;

  let tasks = [];
  if (members.length > 0) {
    const { data, error: taskError } = await db.from("member_tasks")
      .select("id,user_id,title,description,created_at")
      .in("user_id", members.map(member => member.id))
      .order("created_at", { ascending: false });
    if (taskError) throw taskError;
    tasks = data || [];
  }

  const tasksByMember = new Map();
  tasks.forEach(task => {
    if (!tasksByMember.has(task.user_id)) tasksByMember.set(task.user_id, []);
    tasksByMember.get(task.user_id).push(task);
  });

  const mayEditRanks = can("members.manage") || can("members.rank.edit");
  const mayEditTasks = can("members.tasks.edit");

  content.innerHTML = `
    <div class="panel">
      <div class="toolbar">
        <div>
          <h2>Mitgliederübersicht</h2>
          <div class="subtle">Rang 1 bis 12 · Rang 12 ist der höchste Rang</div>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Mitglied</th><th>Rang</th><th>Aufgaben</th><th>Aktion</th></tr></thead>
          <tbody>
            ${members.map(member => {
              const memberTasks = tasksByMember.get(member.id) || [];
              const memberName = member.username || member.display_name || "Mitglied";
              return `
                <tr>
                  <td>${esc(memberName)}</td>
                  <td>
                    ${esc(getRankName(member.rank))}
                    ${mayEditRanks ? `<button class="outline-button small edit-rank" data-id="${member.id}" data-name="${esc(memberName)}" data-rank="${member.rank}">Ändern</button>` : ""}
                  </td>
                  <td>
                    ${memberTasks.length ? memberTasks.map(task => `
                      <div class="task-entry">
                        <div>${esc(task.title)}</div>
                        ${task.description ? `<div class="subtle">${esc(task.description)}</div>` : ""}
                        ${mayEditTasks ? `
                          <button class="outline-button small edit-task" data-id="${task.id}" data-title="${esc(task.title)}" data-description="${esc(task.description || "")}">Bearbeiten</button>
                          <button class="outline-button small danger delete-task" data-id="${task.id}">Entfernen</button>
                        ` : ""}
                      </div>
                    `).join("") : '<span class="subtle">Keine Aufgaben</span>'}
                    ${mayEditTasks ? `<div><button class="gold-button small add-task" data-id="${member.id}" data-name="${esc(memberName)}">Aufgabe zuweisen</button></div>` : ""}
                  </td>
                  <td>
                    ${can("members.remove") && member.role !== "founder_admin" ? `<button class="outline-button small danger remove-member" data-id="${member.id}">Entfernen</button>` : "–"}
                  </td>
                </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
    </div>`;

  content.querySelectorAll(".edit-rank").forEach(button => {
    button.onclick = async () => {
      const rankText = prompt(`Neuen Rang für ${button.dataset.name} eingeben (1–12):`, button.dataset.rank);
      if (rankText === null) return;

      const rank = Number(rankText);
      if (!Number.isInteger(rank) || rank < 1 || rank > 12) {
        alert("Der Rang muss eine ganze Zahl zwischen 1 und 12 sein.");
        return;
      }

      try {
        await rpc("admin_update_member", {
          target_user: button.dataset.id,
          new_display_name: button.dataset.name,
          new_rank: rank
        });
        await renderMembers(content);
      } catch (error) { alert(error.message); }
    };
  });

  content.querySelectorAll(".add-task").forEach(button => {
    button.onclick = async () => {
      const title = prompt(`Neue Aufgabe für ${button.dataset.name}:`);
      if (title === null || !title.trim()) return;

      const description = prompt("Beschreibung der Aufgabe (optional):", "");
      if (description === null) return;

      try {
        const { error } = await db.from("member_tasks").insert({
          user_id: button.dataset.id,
          title: title.trim(),
          description: description.trim(),
          created_by: session.user.id
        });
        if (error) throw error;
        await renderMembers(content);
      } catch (error) { alert(error.message); }
    };
  });

  content.querySelectorAll(".edit-task").forEach(button => {
    button.onclick = async () => {
      const title = prompt("Aufgabe bearbeiten:", button.dataset.title);
      if (title === null || !title.trim()) return;

      const description = prompt("Beschreibung:", button.dataset.description);
      if (description === null) return;

      try {
        const { error } = await db.from("member_tasks").update({
          title: title.trim(),
          description: description.trim(),
          updated_at: new Date().toISOString()
        }).eq("id", button.dataset.id);
        if (error) throw error;
        await renderMembers(content);
      } catch (error) { alert(error.message); }
    };
  });

  content.querySelectorAll(".delete-task").forEach(button => {
    button.onclick = async () => {
      if (!confirmAction("Diese Aufgabe wirklich entfernen?")) return;
      try {
        const { error } = await db.from("member_tasks").delete().eq("id", button.dataset.id);
        if (error) throw error;
        await renderMembers(content);
      } catch (error) { alert(error.message); }
    };
  });

  content.querySelectorAll(".remove-member").forEach(button => {
    button.onclick = async () => {
      if (!confirmAction("Dieses Mitglied wirklich entfernen?")) return;
      try {
        await rpc("remove_member", { target_user: button.dataset.id });
        await renderMembers(content);
      } catch (error) { alert(error.message); }
    };
  });
}

/* ANWESENHEIT */
async function renderAttendance(content) {
  if (!can("attendance.view") && !can("attendance.edit")) return noAccess(content);

  const { data: members, error } = await db.from("profiles")
    .select("id,username,display_name,rank")
    .eq("active", true)
    .order("rank", { ascending: false });
  if (error) throw error;

  const days = Array.from({ length: 28 }, (_, i) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - i);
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
      <div class="subtle">Der neueste Tag steht links. Die Ansicht rolliert täglich weiter.</div>
      <div class="attendance-grid">
        <table>
          <thead><tr><th>Mitglied</th>${days.map(date => `<th>${date.toLocaleDateString("de-DE", {day:"2-digit", month:"2-digit"})}</th>`).join("")}</tr></thead>
          <tbody>
            ${members.map(member => `
              <tr>
                <td>${esc(member.username || member.display_name || "Mitglied")}</td>
                ${days.map(date => {
                  const status = lookup.get(member.id + "|" + dateKey(date));
                  return `<td>${can("attendance.edit")
                    ? `<button class="attendance-cell" data-user="${member.id}" data-day="${dateKey(date)}" data-status="${status ?? -1}" style="background:${status == null ? "#393939" : STATUS_COLORS[status]}">${status == null ? "·" : STATUS[status].slice(0,1)}</button>`
                    : `<span class="status status-${status ?? 0}">${status == null ? "–" : STATUS[status]}</span>`}</td>`;
                }).join("")}
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
    <div class="panel">
      <h2>Gesamtstatistik</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Mitglied</th>${STATUS.map(status => `<th>${status}</th>`).join("")}</tr></thead>
          <tbody>${members.map(member => `<tr data-stat="${member.id}"><td>${esc(member.username || member.display_name || "Mitglied")}</td><td colspan="4">Wird geladen …</td></tr>`).join("")}</tbody>
        </table>
      </div>
    </div>`;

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
      } catch (error) { alert(error.message); }
    };
  });

  const { data: stats, error: statsError } = await db.from("attendance_stats").select("*");
  if (!statsError) {
    members.forEach(member => {
      const stat = (stats || []).find(x => x.user_id === member.id);
      const row = content.querySelector(`[data-stat="${member.id}"]`);
      if (!row) return;

      const counts = stat
        ? [stat.present_count, stat.absent_count, stat.unexcused_count, stat.excused_count]
        : [0, 0, 0, 0];

      row.innerHTML = `<td>${esc(member.username || member.display_name || "Mitglied")}</td>${counts.map(number => `<td>${number}</td>`).join("")}`;
    });
  }
}
