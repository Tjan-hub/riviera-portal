/* RIVIERA – Frontend */

const $ = (id) => document.getElementById(id);

const STATUS = ["Anwesend", "Abwesend", "Unentschuldigt", "Abgemeldet"];
const STATUS_COLORS = ["#27ae60", "#e67e22", "#e53935", "#a855f7"];

const RANK_NAMES = {
  12: "Patron", 11: "Don", 10: "El Cabeza", 9: "El Contador",
  8: "El Asesor", 7: "El Diablo", 6: "El Calavera",
  5: "El Capitan", 4: "Sicario", 3: "Soldado",
  2: "El Hermano", 1: "El Novato"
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
  ["collection.view", "Abgaben ansehen"],
  ["collection.edit", "Abgaben eintragen"],
  ["collection.event.delete", "Einzelne Abgaben löschen"],
  ["collection.history.clear", "Gesamten Abgabeverlauf löschen"],
  ["collection.quote.reset", "Abgaben zurücksetzen"],
  ["protocols.view", "Protokolle ansehen"],
  ["protocols.create", "Protokolle erstellen"],
  ["protocols.edit", "Protokolle bearbeiten"],
  ["protocols.delete", "Protokolle löschen"]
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
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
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
  return !!profile && (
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

  if (!config || !config.SUPABASE_URL ||
      !config.SUPABASE_ANON_KEY ||
      config.SUPABASE_URL.includes("DEIN-PROJEKT")) {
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
        profile.role === "admin" ? "Admin" : getRankName(profile.rank);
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

    // Protokoll-Reiter dynamisch einblenden
    const hasProtocolAccess =
      can("protocols.view") ||
      can("protocols.create") ||
      can("protocols.edit") ||
      can("protocols.delete");

    let protocolNav = document.querySelector('[data-page="protocols"]');

    if (hasProtocolAccess && !protocolNav) {
      protocolNav = document.createElement("button");
      protocolNav.type = "button";
      protocolNav.dataset.page = "protocols";
      protocolNav.textContent = "Protokolle";

      const sampleNav = document.querySelector("[data-page]");
      if (sampleNav) protocolNav.className = sampleNav.className;

      const adminNav = $("adminNav");
      const collectionNav = $("collectionNav");
      const navParent =
        adminNav?.parentElement ||
        collectionNav?.parentElement ||
        sampleNav?.parentElement;

      if (navParent) {
        if (adminNav && adminNav.parentElement === navParent) {
          navParent.insertBefore(protocolNav, adminNav);
        } else {
          navParent.appendChild(protocolNav);
        }
      }
    }

    if (protocolNav) {
      protocolNav.classList.toggle("hidden", !hasProtocolAccess);
      protocolNav.onclick = () => showPage("protocols");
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
    collection: "Abgaben",
    protocols: "Protokolle"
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
  if (page === "protocols") return renderProtocols(content);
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
    record.user_id + "|" + record.day, record.status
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
}/* WOCHENABGABE */
async function renderWeeklySubmission(content) {
  if (!can("weekly_submission.view") &&
      !can("weekly_submission.edit") &&
      !can("weekly_submission.delete") &&
      !can("weekly_submission.history.clear")) return noAccess(content);

  const mayCreateOrEdit = can("weekly_submission.edit");
  const mayChangeStatus = can("weekly_submission.status");
  const mayDelete = can("weekly_submission.delete");
  const mayClear = can("weekly_submission.history.clear");

  const { data: members, error: memberError } = await db.from("profiles")
    .select("id,username,display_name,rank,active")
    .eq("active", true)
    .order("rank", { ascending: false });
  if (memberError) throw memberError;

  const { data: submissions, error: submissionError } = await db.from("weekly_submissions")
    .select("id,item_name,quantity,due_date,created_by,created_at")
    .order("created_at", { ascending: false });
  if (submissionError) throw submissionError;

  const submissionIds = (submissions || []).map(item => item.id);
  let assignments = [];

  if (submissionIds.length > 0) {
    const { data, error } = await db.from("weekly_submission_members")
      .select("id,submission_id,user_id,submitted,submitted_at")
      .in("submission_id", submissionIds);
    if (error) throw error;
    assignments = data || [];
  }

  const { data: allProfiles, error: profilesError } = await db.from("profiles")
    .select("id,username,display_name");
  if (profilesError) throw profilesError;

  const profileNames = new Map((allProfiles || []).map(member => [
    member.id, member.username || member.display_name || "Mitglied"
  ]));

  const assignmentsBySubmission = new Map();
  assignments.forEach(assignment => {
    if (!assignmentsBySubmission.has(assignment.submission_id)) {
      assignmentsBySubmission.set(assignment.submission_id, []);
    }
    assignmentsBySubmission.get(assignment.submission_id).push(assignment);
  });

  content.innerHTML = `
    ${mayCreateOrEdit ? `
      <div class="panel">
        <h2>Neue Wochenabgabe erstellen</h2>
        <p class="subtle">Wähle ein Item, die Anzahl pro Mitglied, eine Frist und die Mitglieder.</p>
        <form id="weeklySubmissionForm">
          <div class="grid-two">
            <label class="field">Item<input id="weeklyItemName" type="text" placeholder="z. B. Metall" required maxlength="120"></label>
            <label class="field">Anzahl pro Mitglied<input id="weeklyQuantity" type="number" min="1" step="1" required></label>
          </div>
          <label class="field">Abgabefrist<input id="weeklyDueDate" type="date" required></label>
          <div class="field">
            <strong>Mitglieder auswählen</strong>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin:10px 0;">
              <button type="button" class="outline-button small" id="weeklySelectAll">Alle auswählen</button>
              <button type="button" class="outline-button small" id="weeklySelectNone">Auswahl aufheben</button>
            </div>
            <div class="panel" style="max-height:240px; overflow-y:auto; padding:12px;">
              ${members.map(member => `
                <label class="checkline" style="display:flex; gap:10px; padding:6px 0;">
                  <input type="checkbox" class="weekly-member-check" value="${member.id}">
                  <span>${esc(member.username || member.display_name || "Mitglied")} · ${esc(getRankName(member.rank))}</span>
                </label>`).join("")}
            </div>
          </div>
          <button class="gold-button" type="submit">Wochenabgabe erstellen</button>
        </form>
      </div>` : ""}
    <div class="panel">
      <div class="toolbar" style="justify-content:space-between;">
        <div>
          <h2>Wochenabgaben & Verlauf</h2>
          <p class="subtle">Grün bedeutet abgegeben, Rot bedeutet noch nicht abgegeben.</p>
        </div>
        ${mayClear ? `<button type="button" class="outline-button danger" id="clearWeeklyHistory">Gesamten Verlauf löschen</button>` : ""}
      </div>
      <div id="weeklyHistory" style="max-height:620px; overflow-y:auto; padding-right:6px;">
        ${submissions.length ? submissions.map(submission => {
          const assigned = assignmentsBySubmission.get(submission.id) || [];
          const submittedCount = assigned.filter(item => item.submitted).length;
          const openCount = assigned.length - submittedCount;

          return `
            <div class="panel" style="margin-bottom:14px;">
              <div style="display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; align-items:flex-start;">
                <div>
                  <h3 style="margin-top:0;">${esc(submission.item_name)}</h3>
                  <div class="subtle">${submission.quantity} Stück pro Mitglied · Frist: ${formatDate(submission.due_date)}</div>
                  <div class="subtle">Erstellt: ${new Date(submission.created_at).toLocaleString("de-DE")}</div>
                </div>
                <div style="text-align:right;">
                  <strong>${submittedCount} / ${assigned.length} abgegeben</strong>
                  <div class="subtle">${openCount} noch offen</div>
                  ${mayCreateOrEdit ? `<button type="button" class="outline-button small weekly-edit" data-id="${submission.id}" data-item="${esc(submission.item_name)}" data-quantity="${submission.quantity}" data-date="${submission.due_date}">Angaben bearbeiten</button>` : ""}
                  ${mayDelete ? `<button type="button" class="outline-button small danger weekly-delete" data-id="${submission.id}" data-item="${esc(submission.item_name)}">Abgabe löschen</button>` : ""}
                </div>
              </div>
              <div style="margin-top:12px;">
                ${assigned.length ? assigned.map(assignment => {
                  const name = profileNames.get(assignment.user_id) || "Unbekanntes Mitglied";
                  return `
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; padding:9px 10px; margin:6px 0; border-radius:8px; background:${assignment.submitted ? "rgba(39,174,96,0.13)" : "rgba(229,57,53,0.13)"}; border:1px solid ${assignment.submitted ? "rgba(39,174,96,0.5)" : "rgba(229,57,53,0.5)"};">
                      <div>
                        <strong>${esc(name)}</strong>
                        <div style="color:${assignment.submitted ? "#27ae60" : "#e53935"}; font-size:0.9em;">${assignment.submitted ? "Abgegeben" : "Nicht abgegeben"}</div>
                        ${assignment.submitted_at ? `<div class="subtle">Eingetragen: ${new Date(assignment.submitted_at).toLocaleString("de-DE")}</div>` : ""}
                      </div>
                      ${mayChangeStatus ? `<button type="button" class="${assignment.submitted ? "outline-button" : "gold-button"} small weekly-status" data-id="${assignment.id}" data-submitted="${assignment.submitted}">${assignment.submitted ? "Zurück auf offen" : "Als abgegeben markieren"}</button>` : ""}
                    </div>`;
                }).join("") : '<div class="subtle">Keine Mitglieder zugeordnet.</div>'}
              </div>
            </div>`;
        }).join("") : '<div class="subtle">Es wurden noch keine Wochenabgaben erstellt.</div>'}
      </div>
    </div>`;

  $("weeklySelectAll")?.addEventListener("click", () => {
    content.querySelectorAll(".weekly-member-check").forEach(check => check.checked = true);
  });

  $("weeklySelectNone")?.addEventListener("click", () => {
    content.querySelectorAll(".weekly-member-check").forEach(check => check.checked = false);
  });

  $("clearWeeklyHistory")?.addEventListener("click", async () => {
    if (!confirmAction("Wirklich den gesamten Wochenabgabe-Verlauf einschließlich aller Mitglieder-Zuordnungen löschen?")) return;
    try {
      await rpc("clear_weekly_submission_history");
      alert("Der Wochenabgabe-Verlauf wurde gelöscht.");
      await renderWeeklySubmission(content);
    } catch (error) {
      alert(error.message || "Der Verlauf konnte nicht gelöscht werden.");
    }
  });

  content.querySelectorAll(".weekly-delete").forEach(button => {
    button.onclick = async () => {
      if (!confirmAction(`Die Wochenabgabe "${button.dataset.item}" wirklich löschen? Zugehörige Mitglieder-Status werden ebenfalls gelöscht.`)) return;
      try {
        button.disabled = true;
        await rpc("delete_weekly_submission", {
          p_submission_id: button.dataset.id
        });
        await renderWeeklySubmission(content);
      } catch (error) {
        button.disabled = false;
        alert(error.message || "Die Wochenabgabe konnte nicht gelöscht werden.");
      }
    };
  });

  const createForm = $("weeklySubmissionForm");
  if (createForm) {
    createForm.onsubmit = async event => {
      event.preventDefault();

      const itemName = $("weeklyItemName")?.value.trim();
      const quantity = Number($("weeklyQuantity")?.value);
      const dueDate = $("weeklyDueDate")?.value;
      const memberIds = [...content.querySelectorAll(".weekly-member-check:checked")].map(check => check.value);

      if (!itemName) return alert("Bitte einen Itemnamen eingeben.");
      if (!Number.isInteger(quantity) || quantity < 1) return alert("Bitte eine gültige Anzahl eingeben.");
      if (!dueDate) return alert("Bitte eine Abgabefrist auswählen.");
      if (!memberIds.length) return alert("Bitte mindestens ein Mitglied auswählen.");

      try {
        const submitButton = createForm.querySelector('button[type="submit"]');
        if (submitButton) submitButton.disabled = true;

        await rpc("create_weekly_submission", {
          p_item_name: itemName,
          p_quantity: quantity,
          p_due_date: dueDate,
          p_member_ids: memberIds
        });

        alert("Die Wochenabgabe wurde erstellt.");
        await renderWeeklySubmission(content);
      } catch (error) {
        alert(error.message || "Die Wochenabgabe konnte nicht erstellt werden.");
        const submitButton = createForm.querySelector('button[type="submit"]');
        if (submitButton) submitButton.disabled = false;
      }
    };
  }

  content.querySelectorAll(".weekly-edit").forEach(button => {
    button.onclick = async () => {
      const newItem = prompt("Itemname ändern:", button.dataset.item);
      if (newItem === null || !newItem.trim()) return;
      const newQuantityText = prompt("Anzahl pro Mitglied ändern:", button.dataset.quantity);
      if (newQuantityText === null) return;
      const newQuantity = Number(newQuantityText);
      if (!Number.isInteger(newQuantity) || newQuantity < 1) {
        return alert("Die Anzahl muss eine ganze Zahl ab 1 sein.");
      }
      const newDate = prompt("Neue Abgabefrist (JJJJ-MM-TT):", button.dataset.date);
      if (newDate === null) return;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) return alert("Bitte das Datum im Format JJJJ-MM-TT eingeben.");

      try {
        await rpc("update_weekly_submission", {
          p_submission_id: button.dataset.id,
          p_item_name: newItem.trim(),
          p_quantity: newQuantity,
          p_due_date: newDate
        });
        await renderWeeklySubmission(content);
      } catch (error) {
        alert(error.message || "Die Wochenabgabe konnte nicht bearbeitet werden.");
      }
    };
  });

  content.querySelectorAll(".weekly-status").forEach(button => {
    button.onclick = async () => {
      const nextStatus = button.dataset.submitted !== "true";
      try {
        button.disabled = true;
        await rpc("set_weekly_submission_status", {
          p_assignment_id: button.dataset.id,
          p_submitted: nextStatus
        });
        await renderWeeklySubmission(content);
      } catch (error) {
        button.disabled = false;
        alert(error.message || "Der Status konnte nicht geändert werden.");
      }
    };
  });
}

/* LAGER */
async function renderStorage(content, key) {
  const prefix = key;
  const viewPermission = prefix + ".view";
  const itemsPermission = prefix + ".items";
  const movePermission = prefix + ".move";
  const removePermission = prefix + ".items.remove";
  const deleteLogPermission = prefix + ".logs.delete";
  const clearLogPermission = prefix + ".logs.clear";

  if (!can(viewPermission) && !can(itemsPermission) &&
      !can(movePermission) && !can(removePermission) &&
      !can(deleteLogPermission) && !can(clearLogPermission)) return noAccess(content);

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

  const storageNames = {
    main_storage: "Hauptlager",
    leader_storage: "Leaderlager",
    weapon_storage: "Waffenlager"
  };

  content.innerHTML = `
    <div class="panel">
      <h2>Bestand & Buchungen</h2>
      ${can(itemsPermission) ? `
        <form id="newItem" class="inline-form">
          <input id="itemName" placeholder="Neues Item anlegen" required>
          <button class="gold-button small">Item hinzufügen</button>
        </form>` : ""}
      ${can(movePermission) ? `
        <form id="moveItem" class="toolbar">
          <label class="field">Item suchen
            <input id="moveItemSearch" type="text" placeholder="Itemnamen eingeben ..." autocomplete="off" required>
            <input id="moveSelect" type="hidden">
            <div id="moveSuggestions" class="panel" style="display:none; margin-top:6px; padding:8px; max-height:180px; overflow-y:auto;"></div>
            <div id="selectedItemInfo" class="subtle"></div>
          </label>
          <label class="field">Anzahl<input id="moveQty" type="number" min="1" step="1" required></label>
          <label class="field">Aktion<select id="moveAction"><option value="in">Einlagern</option><option value="out">Auslagern</option></select></label>
          <label class="field">Bemerkung<input id="moveNote" placeholder="Bemerkung"></label>
          <button class="gold-button">Buchen</button>
        </form>` : ""}
      <div class="toolbar" style="justify-content:space-between;"><h3>Gesamtbestand</h3></div>
      <div class="table-wrap scroll-box">
        <table>
          <thead><tr><th>Item</th><th>Anzahl</th>${can(removePermission) ? "<th>Aktion</th>" : ""}</tr></thead>
          <tbody>
            ${items.map(item => `
              <tr>
                <td>${esc(item.name)}</td>
                <td>${item.quantity}</td>
                ${can(removePermission) ? `<td><button class="outline-button small danger remove-storage-item" data-id="${item.id}" data-name="${esc(item.name)}">Entfernen</button></td>` : ""}
              </tr>`).join("") || `<tr><td colspan="${can(removePermission) ? 3 : 2}">Noch keine Items vorhanden.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <div class="toolbar" style="justify-content:space-between; align-items:center;">
        <div>
          <h2>Lagerprotokolle – ${storageNames[prefix] || prefix}</h2>
          <p class="subtle">Die letzten 200 Einträge werden angezeigt.</p>
        </div>
        ${can(clearLogPermission) ? `<button type="button" class="outline-button danger" id="clearStorageLogs">Verlauf löschen</button>` : ""}
      </div>
      ${can(clearLogPermission) ? `
        <label class="checkline" style="margin:10px 0;">
          <input type="checkbox" id="resetStorageStock">
          Bestand aller aktiven Items beim Löschen ebenfalls auf 0 setzen
        </label>` : ""}
      <div class="panel scroll-box">
        ${logs.map(log => {
          const isDelete = log.action === "delete" || log.action === "remove";
          const actionLabel = log.action === "in" ? "Eingelagert" :
            log.action === "out" ? "Ausgelagert" : "Gelöscht";
          return `
            <div class="log-entry">
              <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                <strong>${esc(log.actor_name || "Mitglied")}</strong>
                ${can(deleteLogPermission) ? `
                  <button type="button" class="outline-button small danger delete-storage-log"
                    data-id="${log.id}" data-item="${esc(log.item_name)}"
                    data-action="${log.action}" data-quantity="${log.quantity}">
                    Eintrag löschen
                  </button>` : ""}
              </div>
              <div>${actionLabel}: ${esc(log.item_name)}${isDelete ? "" : ` × ${log.quantity}`}</div>
              ${isDelete
                ? `<div style="color:#e53935; font-weight:bold;">Item wurde aus dem Lager entfernt</div>`
                : `<div class="subtle">Bemerkung: ${esc(log.note || "–")}</div>`}
              <div class="subtle">${new Date(log.created_at).toLocaleString("de-DE")}</div>
            </div><hr>`;
        }).join("") || '<div class="subtle">Noch keine Protokolle.</div>'}
      </div>
    </div>`;

  const newItemForm = $("newItem");
  if (newItemForm) {
    newItemForm.onsubmit = async event => {
      event.preventDefault();
      const itemNameField = $("itemName");
      if (!itemNameField) return;
      try {
        await rpc("add_inventory_item", {
          storage_name: prefix,
          item_name: itemNameField.value.trim()
        });
        await renderStorage(content, key);
      } catch (error) { alert(error.message); }
    };
  }

  const searchField = $("moveItemSearch");
  const selectedField = $("moveSelect");
  const suggestions = $("moveSuggestions");
  const selectedInfo = $("selectedItemInfo");

  if (searchField && selectedField && suggestions) {
    function showSuggestions() {
      const search = searchField.value.trim().toLowerCase();
      selectedField.value = "";
      if (selectedInfo) selectedInfo.textContent = "";
      const matches = items.filter(item => item.name.toLowerCase().includes(search));

      if (!search || matches.length === 0) {
        suggestions.style.display = "none";
        suggestions.innerHTML = "";
        return;
      }

      suggestions.innerHTML = matches.map(item => `
        <button type="button" class="outline-button" data-id="${item.id}"
          data-name="${esc(item.name)}" data-quantity="${item.quantity}"
          style="display:block; width:100%; text-align:left; margin-bottom:5px;">
          ${esc(item.name)} <span class="subtle">– Bestand: ${item.quantity}</span>
        </button>`).join("");

      suggestions.style.display = "block";
      suggestions.querySelectorAll("button").forEach(button => {
        button.onclick = () => {
          selectedField.value = button.dataset.id;
          searchField.value = button.dataset.name;
          suggestions.style.display = "none";
          if (selectedInfo) {
            selectedInfo.textContent = "Ausgewählt: " + button.dataset.name + " · Bestand: " + button.dataset.quantity;
          }
        };
      });
    }
    searchField.oninput = showSuggestions;
    searchField.onfocus = showSuggestions;
  }

  const moveItemForm = $("moveItem");
  if (moveItemForm) {
    moveItemForm.onsubmit = async event => {
      event.preventDefault();
      const itemId = $("moveSelect");
      const quantity = $("moveQty");
      const action = $("moveAction");
      const note = $("moveNote");

      if (!itemId || !itemId.value) {
        return alert("Bitte zuerst ein vorhandenes Item aus den Vorschlägen auswählen.");
      }
      if (!quantity || !action || !note) return alert("Ein Lager-Eingabefeld fehlt.");

      const amount = Number(quantity.value);
      if (!Number.isInteger(amount) || amount < 1) return alert("Bitte eine gültige Anzahl eingeben.");

      try {
        await rpc("move_inventory_item", {
          item_id: itemId.value,
          move_action: action.value,
          move_quantity: amount,
          move_note: note.value
        });
        await renderStorage(content, key);
      } catch (error) { alert(error.message); }
    };
  }

  content.querySelectorAll(".remove-storage-item").forEach(button => {
    button.onclick = async () => {
      const itemName = button.dataset.name || "dieses Item";
      if (!confirmAction(`"${itemName}" wirklich aus dem Lager entfernen?\n\nDer Artikel wird deaktiviert. Die bisherigen Lagerprotokolle bleiben erhalten.`)) return;
      try {
        button.disabled = true;
        await rpc("remove_inventory_item", { target_item: button.dataset.id });
        await renderStorage(content, key);
      } catch (error) {
        button.disabled = false;
        alert(error.message);
      }
    };
  });

  content.querySelectorAll(".delete-storage-log").forEach(button => {
    button.onclick = async () => {
      const action = button.dataset.action;
      let warning = `Protokolleintrag für "${button.dataset.item}" löschen?`;
      if (action === "in" || action === "out") {
        warning += "\n\nDie zugehörige Lagerbuchung wird dabei rückgängig gemacht.";
      } else {
        warning += "\n\nDer entfernte Artikel wird dadurch nicht wieder aktiviert.";
      }
      if (!confirmAction(warning)) return;

      try {
        button.disabled = true;
        await rpc("delete_inventory_log", {
          p_log_id: button.dataset.id
        });
        await renderStorage(content, key);
      } catch (error) {
        button.disabled = false;
        alert(error.message || "Der Protokolleintrag konnte nicht gelöscht werden.");
      }
    };
  });

  const clearLogsButton = $("clearStorageLogs");
  if (clearLogsButton) {
    clearLogsButton.onclick = async () => {
      const resetStock = $("resetStorageStock")?.checked || false;
      const warning = resetStock
        ? `Den gesamten Verlauf von ${storageNames[prefix]} löschen und alle aktiven Bestände auf 0 setzen?`
        : `Den gesamten Verlauf von ${storageNames[prefix]} löschen?\n\nDie aktuellen Lagerbestände bleiben unverändert.`;
      if (!confirmAction(warning)) return;

      try {
        clearLogsButton.disabled = true;
        await rpc("clear_inventory_history", {
          p_storage: prefix,
          p_reset_stock: resetStock
        });
        alert("Der Lagerverlauf wurde gelöscht.");
        await renderStorage(content, key);
      } catch (error) {
        clearLogsButton.disabled = false;
        alert(error.message || "Der Lagerverlauf konnte nicht gelöscht werden.");
      }
    };
  }
}/* ADMIN UND RECHTE */
async function renderAdmin(content) {
  if (!(profile.role === "founder_admin" || profile.role === "admin" || can("permissions.grant"))) {
    return noAccess(content);
  }

  const { data: members, error } = await db.from("profiles")
    .select("id,username,display_name,rank,role,active")
    .eq("active", true)
    .order("username");
  if (error) throw error;

  const mayGrant = profile.role === "founder_admin" ||
    profile.role === "admin" || can("permissions.grant");

  content.innerHTML = `
    <div class="panel">
      <h2>Mitgliederrechte</h2>
      <label class="field">Mitglied auswählen
        <select id="permMember">
          ${members.map(member => `
            <option value="${member.id}">
              ${esc(member.username || member.display_name || "Mitglied")}
              – ${esc(getRankName(member.rank))}
            </option>`).join("")}
        </select>
      </label>
      <div id="permissionChecks" class="permission-list"></div>
      <button id="savePermissions" class="gold-button" ${mayGrant ? "" : "disabled"}>Berechtigungen speichern</button>
    </div>
    <div class="panel">
      <h2>Registrierung</h2>
      <p class="subtle">Aktueller Status: ${registrationOpen ? "offen" : "gesperrt"}</p>
      ${can("registration.manage") ? `<button id="toggleRegistration" class="gold-button">${registrationOpen ? "Registrierung sperren" : "Registrierung öffnen"}</button>` : "Keine Berechtigung zum Ändern."}
    </div>
    <div class="panel">
      <h2>Admin-Regeln</h2>
      <p class="subtle">Der Gründer-Admin ist geschützt. Der zweite Admin kann vom Gründer entfernt werden. Maximal zwei Admin-Konten.</p>
      ${profile.role === "founder_admin" ? `
        <label class="field">Zweiten Admin ernennen
          <select id="secondAdmin">
            ${members.filter(member => member.id !== profile.id).map(member => `
              <option value="${member.id}">${esc(member.username || member.display_name || "Mitglied")} – ${esc(getRankName(member.rank))}</option>
            `).join("")}
          </select>
        </label>
        <button id="appointAdmin" class="gold-button">Als zweiten Admin ernennen</button>` : ""}
    </div>`;

  const select = $("permMember");

  async function loadChecks() {
    if (!select) return;
    const target = select.value;
    const { data, error } = await db.from("member_permissions")
      .select("permission")
      .eq("user_id", target);
    if (error) throw error;

    const current = new Set((data || []).map(item => item.permission));
    const checks = $("permissionChecks");
    if (!checks) return;

    checks.innerHTML = PERMISSIONS.map(([key, label]) => `
      <label class="checkline">
        <input type="checkbox" value="${key}" ${current.has(key) ? "checked" : ""}>
        ${esc(label)}
      </label>`).join("");
  }

  if (select) {
    select.onchange = loadChecks;
    await loadChecks();
  }

  const saveButton = $("savePermissions");
  if (mayGrant && saveButton) {
    saveButton.onclick = async () => {
      const checks = $("permissionChecks");
      const permissions = checks
        ? [...checks.querySelectorAll("input:checked")].map(input => input.value)
        : [];
      try {
        await rpc("set_member_permissions", {
          target_user: select.value,
          new_permissions: permissions
        });
        msg("Berechtigungen gespeichert.");
      } catch (error) { alert(error.message); }
    };
  }

  const toggleButton = $("toggleRegistration");
  if (toggleButton) {
    toggleButton.onclick = async () => {
      try {
        registrationOpen = await rpc("set_registration_open", {
          new_open: !registrationOpen
        });
        await renderAdmin(content);
      } catch (error) { alert(error.message); }
    };
  }

  const appointButton = $("appointAdmin");
  if (appointButton) {
    appointButton.onclick = async () => {
      const secondAdmin = $("secondAdmin");
      if (!secondAdmin) return alert("Bitte zuerst ein Mitglied auswählen.");
      try {
        await rpc("appoint_second_admin", { target_user: secondAdmin.value });
        alert("Zweiter Admin ernannt.");
        await boot();
      } catch (error) { alert(error.message); }
    };
  }
}

/* ABGABEN */
async function renderCollection(content) {
  const mayView = can("collection.view") || can("collection.edit") ||
    can("collection.event.delete") || can("collection.history.clear") ||
    can("collection.quote.reset");

  const mayEdit = can("collection.edit");
  const mayDeleteEvent = can("collection.event.delete");
  const mayClearHistory = can("collection.history.clear");
  const mayResetQuotes = can("collection.quote.reset");

  if (!mayView) return noAccess(content);

  const [membersResult, eventsResult, participantsResult] = await Promise.all([
    db.from("profiles")
      .select("id,username,display_name,rank,created_at")
      .eq("active", true)
      .order("username"),

    db.from("collection_events")
      .select("id,item_name,quantity,created_by,created_at")
      .order("created_at", { ascending: false }),

    db.from("collection_participants")
      .select("id,event_id,user_id")
  ]);

  if (membersResult.error) throw membersResult.error;
  if (eventsResult.error) throw eventsResult.error;
  if (participantsResult.error) throw participantsResult.error;

  const members = membersResult.data || [];
  const events = eventsResult.data || [];
  const participants = participantsResult.data || [];

  const memberById = new Map(members.map(member => [member.id, member]));
  const eventById = new Map(events.map(event => [event.id, event]));

  const participantsByEvent = new Map();
  const abgabeCounts = new Map(members.map(member => [member.id, 0]));

  participants.forEach(participant => {
    if (!participantsByEvent.has(participant.event_id)) {
      participantsByEvent.set(participant.event_id, []);
    }

    participantsByEvent.get(participant.event_id).push(participant.user_id);

    const member = memberById.get(participant.user_id);
    const event = eventById.get(participant.event_id);

    if (!member || !event || !member.created_at || !event.created_at) return;

    const joinedAt = new Date(member.created_at).getTime();
    const submittedAt = new Date(event.created_at).getTime();

    // Nur Abgaben ab dem Beitrittsdatum des jeweiligen Mitglieds zählen.
    if (submittedAt >= joinedAt) {
      abgabeCounts.set(
        member.id,
        (abgabeCounts.get(member.id) || 0) + 1
      );
    }
  });

  const memberName = id => {
    const member = memberById.get(id);
    return member
      ? (member.username || member.display_name || "Mitglied")
      : "Unbekanntes Mitglied";
  };

  const formatDateTime = value => value
    ? new Date(value).toLocaleString("de-DE", {
        dateStyle: "short",
        timeStyle: "short"
      })
    : "–";

  // Für jedes Mitglied wird die Gruppe ab dessen Beitritt betrachtet.
  // Der Nenner enthält alle Teilnehmer-Abgaben in diesem Zeitraum.
  const quotaByMember = new Map();

  members.forEach(member => {
    const joinedAt = member.created_at
      ? new Date(member.created_at).getTime()
      : Infinity;

    let groupAbgaben = 0;
    let ownAbgaben = 0;

    events.forEach(event => {
      const eventTime = event.created_at
        ? new Date(event.created_at).getTime()
        : NaN;

      if (eventTime < joinedAt || !Number.isFinite(eventTime)) return;

      const eventParticipants = participantsByEvent.get(event.id) || [];

      groupAbgaben += eventParticipants.length;

      ownAbgaben += eventParticipants.filter(
        userId => userId === member.id
      ).length;
    });

    const percentage = groupAbgaben > 0
      ? (ownAbgaben / groupAbgaben) * 100
      : 0;

    quotaByMember.set(member.id, {
      ownAbgaben,
      groupAbgaben,
      percentage
    });
  });

  content.innerHTML = `
    ${mayEdit ? `
      <section class="panel">
        <h2>Neue Abgabe eintragen</h2>

        <form id="collectionForm">
          <label class="field">Was wurde abgegeben?
            <input id="collectionItem"
              type="text"
              maxlength="120"
              required
              placeholder="z. B. Metall, Holz, Material">
          </label>

          <label class="field">Menge
            <input id="collectionQuantity"
              type="number"
              min="1"
              step="1"
              required
              placeholder="z. B. 90">
          </label>

          <div class="field">
            <div class="row-between">
              <strong>Mitglieder auswählen</strong>

              <div class="button-row">
                <button type="button" class="small-button" id="collectionSelectAll">
                  Alle auswählen
                </button>

                <button type="button" class="small-button" id="collectionSelectNone">
                  Auswahl aufheben
                </button>
              </div>
            </div>

            <div class="collection-member-list" id="collectionMemberList">
              ${members.map(member => `
                <label class="checkline">
                  <input type="checkbox"
                    name="collectionMember"
                    value="${esc(member.id)}">

                  ${esc(member.username || member.display_name || "Mitglied")}
                  – ${esc(getRankName(member.rank))}
                </label>
              `).join("") || '<p class="subtle">Keine aktiven Mitglieder gefunden.</p>'}
            </div>
          </div>

          <p class="subtle">
            Jede ausgewählte Person erhält eine eigene Abgabe.
            Die Menge wird im Verlauf gespeichert.
          </p>

          <button type="submit"
            class="gold-button"
            id="saveCollection">
            Abgabe speichern
          </button>

          <p id="collectionMessage" class="subtle" aria-live="polite"></p>
        </form>
      </section>
    ` : ""}

    <section class="panel">
      <div class="toolbar" style="justify-content:space-between;">
        <div>
          <h2>Abgabequoten</h2>
          <p class="subtle">
            Die Quote berechnet sich aus den eigenen Abgaben im Verhältnis
            zu allen Gruppenabgaben seit dem jeweiligen Beitrittsdatum.
            Frühere Abgaben werden nicht berücksichtigt.
          </p>
        </div>

        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${mayResetQuotes ? `
            <button type="button"
              class="outline-button danger"
              id="resetCollectionQuotes">
              Abgaben zurücksetzen
            </button>
          ` : ""}

          ${mayClearHistory ? `
            <button type="button"
              class="outline-button danger"
              id="clearCollectionHistory">
              Gesamten Verlauf löschen
            </button>
          ` : ""}
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Mitglied</th>
              <th>Eigene Abgaben</th>
              <th>Gruppenabgaben seit Beitritt</th>
              <th>Quote</th>
            </tr>
          </thead>

          <tbody>
            ${members.map(member => {
              const quota = quotaByMember.get(member.id) || {
                ownAbgaben: 0,
                groupAbgaben: 0,
                percentage: 0
              };

              return `
                <tr>
                  <td>${esc(member.username || member.display_name || "Mitglied")}</td>
                  <td>${quota.ownAbgaben}</td>
                  <td>${quota.groupAbgaben}</td>
                  <td>
                    <strong>
                      ${quota.percentage.toLocaleString("de-DE", {
                        maximumFractionDigits: 1
                      })} %
                    </strong>
                  </td>
                </tr>
              `;
            }).join("") || '<tr><td colspan="4">Keine Mitglieder vorhanden.</td></tr>'}
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <h2>Abgabeverlauf</h2>
      <p class="subtle">Die neuesten Einträge stehen oben.</p>

      <div class="collection-history" id="collectionHistory">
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
                · Eingetragen von: ${esc(memberName(event.created_by))}
              </p>

              <p>
                <strong>Abgaben (${ids.length}):</strong>
                ${ids.length
                  ? ids.map(id => esc(memberName(id))).join(", ")
                  : "Keine Angaben"}
              </p>

              ${mayDeleteEvent ? `
                <button type="button"
                  class="outline-button small danger delete-collection-event"
                  data-id="${esc(event.id)}"
                  data-item="${esc(event.item_name)}">
                  Diese Abgabe löschen
                </button>
              ` : ""}
            </article>
          `;
        }).join("") || '<p class="subtle">Bisher wurden keine Abgaben eingetragen.</p>'}
      </div>
    </section>
  `;

  $("collectionSelectAll")?.addEventListener("click", () => {
    $("collectionMemberList")
      ?.querySelectorAll('input[name="collectionMember"]')
      .forEach(input => input.checked = true);
  });

  $("collectionSelectNone")?.addEventListener("click", () => {
    $("collectionMemberList")
      ?.querySelectorAll('input[name="collectionMember"]')
      .forEach(input => input.checked = false);
  });

  content.querySelectorAll(".delete-collection-event").forEach(button => {
    button.onclick = async () => {
      if (!confirmAction(
        `Den Eintrag "${button.dataset.item}" wirklich löschen?\n\n` +
        "Die zugehörigen Abgaben werden ebenfalls entfernt und die Quoten neu berechnet."
      )) return;

      try {
        button.disabled = true;

        await rpc("delete_collection_event", {
          target_event: button.dataset.id
        });

        await renderCollection(content);
      } catch (error) {
        button.disabled = false;
        alert(error.message || "Die Abgabe konnte nicht gelöscht werden.");
      }
    };
  });

  $("clearCollectionHistory")?.addEventListener("click", async () => {
    if (!confirmAction(
      "Wirklich den gesamten Abgabeverlauf einschließlich aller Abgaben löschen?\n\n" +
      "Alle Quoten stehen danach auf 0 %."
    )) return;

    try {
      await rpc("clear_collection_history");

      alert("Der gesamte Abgabeverlauf wurde gelöscht. Alle Quoten stehen jetzt auf 0 %.");

      await renderCollection(content);
    } catch (error) {
      alert(error.message || "Der Abgabeverlauf konnte nicht gelöscht werden.");
    }
  });

  $("resetCollectionQuotes")?.addEventListener("click", async () => {
    if (!confirmAction(
      "Alle Abgaben zurücksetzen?\n\n" +
      "Dabei werden alle gespeicherten Abgaben gelöscht und alle Quoten auf 0 % gesetzt."
    )) return;

    try {
      await rpc("reset_collection_quotes");

      alert("Alle Abgaben wurden zurückgesetzt.");

      await renderCollection(content);
    } catch (error) {
      alert(error.message || "Die Abgaben konnten nicht zurückgesetzt werden.");
    }
  });

  const form = $("collectionForm");
  const memberList = $("collectionMemberList");

  if (form) {
    form.onsubmit = async event => {
      event.preventDefault();

      const itemName = $("collectionItem")?.value.trim();
      const quantity = Number($("collectionQuantity")?.value);

      const memberIds = memberList
        ? [...memberList.querySelectorAll('input[name="collectionMember"]:checked')]
            .map(input => input.value)
        : [];

      const message = $("collectionMessage");
      const saveButton = $("saveCollection");

      try {
        if (!itemName) {
          throw new Error("Bitte gib ein, was abgegeben wurde.");
        }

        if (!Number.isInteger(quantity) || quantity < 1) {
          throw new Error("Bitte gib eine gültige Menge ein.");
        }

        if (!memberIds.length) {
          throw new Error("Bitte wähle mindestens ein Mitglied aus.");
        }

        if (saveButton) saveButton.disabled = true;
        if (message) message.textContent = "Abgabe wird gespeichert…";

        await rpc("create_collection_event", {
          p_item_name: itemName,
          p_quantity: quantity,
          p_member_ids: memberIds
        });

        await renderCollection(content);
        msg("Abgabe erfolgreich gespeichert.");
      } catch (error) {
        if (message) {
          message.textContent =
            error.message || "Die Abgabe konnte nicht gespeichert werden.";
        }

        if (saveButton) saveButton.disabled = false;
      }
    };
  }
}

/* PROTOKOLLE */
async function renderProtocols(content) {
  const mayView = can("protocols.view");
  const mayCreate = can("protocols.create");
  const mayEdit = can("protocols.edit");
  const mayDelete = can("protocols.delete");

  if (!mayView && !mayCreate && !mayEdit && !mayDelete) {
    return noAccess(content);
  }

  let selectedProtocolId = null;

  const canReadProtocols = mayView || mayEdit || mayDelete;

  let protocols = [];

  if (canReadProtocols) {
    const { data, error } = await db.from("protocols")
      .select("id,title,content,created_by,created_at,updated_by,updated_at,created_by_name,updated_by_name")
      .order("created_at", { ascending: false });

    if (error) throw error;
    protocols = data || [];
  }

  function showProtocolList() {
    selectedProtocolId = null;

    content.innerHTML = `
      ${mayCreate ? `
        <section class="panel">
          <h2>Neues Protokoll erstellen</h2>

          <form id="protocolCreateForm">
            <label class="field">Titel
              <input id="protocolTitle"
                type="text"
                maxlength="200"
                required
                placeholder="Titel des Protokolls">
            </label>

            <label class="field">Protokolltext
              <textarea id="protocolContent"
                required
                rows="12"
                placeholder="Hier den vollständigen Protokolltext eingeben..."
                style="width:100%; min-height:220px; resize:vertical;"></textarea>
            </label>

            <button type="submit" class="gold-button" id="protocolCreateButton">
              Protokoll speichern
            </button>

            <p id="protocolCreateMessage" class="subtle" aria-live="polite"></p>
          </form>
        </section>
      ` : ""}

      <section class="panel">
        <h2>Gespeicherte Protokolle</h2>

        ${!canReadProtocols
          ? '<p class="subtle">Du kannst Protokolle erstellen, hast aber keine Berechtigung, gespeicherte Protokolle anzusehen.</p>'
          : protocols.length
            ? protocols.map(protocol => `
                <article class="protocol-list-item"
                  style="padding:14px; margin:10px 0; border:1px solid rgba(212,175,55,0.25); border-radius:10px;">
                  <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap;">
                    <div style="flex:1; min-width:180px;">
                      <h3 style="margin:0 0 8px;">${esc(protocol.title)}</h3>
                      <div class="subtle">
                        Erstellt von ${esc(protocol.created_by_name || "Unbekannt")}
                        · ${protocol.created_at ? new Date(protocol.created_at).toLocaleString("de-DE") : "–"}
                      </div>
                      ${protocol.updated_at ? `
                        <div class="subtle">
                          Zuletzt bearbeitet von ${esc(protocol.updated_by_name || "Unbekannt")}
                          · ${new Date(protocol.updated_at).toLocaleString("de-DE")}
                        </div>
                      ` : ""}
                    </div>

                    <button type="button"
                      class="gold-button small open-protocol"
                      data-id="${esc(protocol.id)}">
                      Protokoll öffnen
                    </button>
                  </div>
                </article>
              `).join("")
            : '<p class="subtle">Es wurden noch keine Protokolle erstellt.</p>'
        }
      </section>
    `;

    const createForm = $("protocolCreateForm");

    if (createForm) {
      createForm.onsubmit = async event => {
        event.preventDefault();

        const title = $("protocolTitle")?.value.trim();
        const text = $("protocolContent")?.value.trim();
        const button = $("protocolCreateButton");
        const message = $("protocolCreateMessage");

        if (!title) {
          if (message) message.textContent = "Bitte einen Titel eingeben.";
          return;
        }

        if (!text) {
          if (message) message.textContent = "Bitte einen Protokolltext eingeben.";
          return;
        }

        try {
          if (button) button.disabled = true;
          if (message) message.textContent = "Protokoll wird gespeichert…";

          await rpc("create_protocol", {
            p_title: title,
            p_content: text
          });

          alert("Das Protokoll wurde gespeichert.");

          const { data, error } = await db.from("protocols")
            .select("id,title,content,created_by,created_at,updated_by,updated_at,created_by_name,updated_by_name")
            .order("created_at", { ascending: false });

          if (error) throw error;

          protocols = data || [];
          showProtocolList();
        } catch (error) {
          if (message) message.textContent =
            error.message || "Das Protokoll konnte nicht gespeichert werden.";

          if (button) button.disabled = false;
        }
      };
    }

    content.querySelectorAll(".open-protocol").forEach(button => {
      button.onclick = () => {
        const protocol = protocols.find(item => item.id === button.dataset.id);
        if (protocol) showProtocolDetail(protocol);
      };
    });
  }

  function showProtocolDetail(protocol) {
    selectedProtocolId = protocol.id;

    content.innerHTML = `
      <section class="panel">
        <div class="toolbar" style="justify-content:space-between; align-items:center;">
          <button type="button" class="outline-button" id="protocolBack">
            ← Zurück zu allen Protokollen
          </button>

          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${mayEdit ? `
              <button type="button" class="gold-button small" id="protocolEdit">
                Bearbeiten
              </button>
            ` : ""}

            ${mayDelete ? `
              <button type="button" class="outline-button danger small" id="protocolDelete">
                Löschen
              </button>
            ` : ""}
          </div>
        </div>

        <h2>${esc(protocol.title)}</h2>

        <div class="subtle">
          Erstellt von ${esc(protocol.created_by_name || "Unbekannt")}
          · ${protocol.created_at ? new Date(protocol.created_at).toLocaleString("de-DE") : "–"}
        </div>

        ${protocol.updated_at ? `
          <div class="subtle">
            Zuletzt bearbeitet von ${esc(protocol.updated_by_name || "Unbekannt")}
            · ${new Date(protocol.updated_at).toLocaleString("de-DE")}
          </div>
        ` : ""}

        <div class="protocol-full-text"
          style="margin-top:20px; padding:16px; border:1px solid rgba(212,175,55,0.25); border-radius:10px; white-space:pre-wrap; overflow-wrap:anywhere; max-height:70vh; overflow-y:auto; line-height:1.6;">${esc(protocol.content)}</div>
      </section>
    `;

    $("protocolBack")?.addEventListener("click", showProtocolList);

    $("protocolEdit")?.addEventListener("click", () => {
      showProtocolEditor(protocol);
    });

    $("protocolDelete")?.addEventListener("click", async () => {
      if (!confirmAction(
        `Das Protokoll "${protocol.title}" wirklich löschen?\n\nDieser Vorgang kann nicht rückgängig gemacht werden.`
      )) return;

      try {
        const button = $("protocolDelete");
        if (button) button.disabled = true;

        await rpc("delete_protocol", {
          target_protocol: protocol.id
        });

        alert("Das Protokoll wurde gelöscht.");

        const { data, error } = await db.from("protocols")
          .select("id,title,content,created_by,created_at,updated_by,updated_at,created_by_name,updated_by_name")
          .order("created_at", { ascending: false });

        if (error) throw error;

        protocols = data || [];
        showProtocolList();
      } catch (error) {
        alert(error.message || "Das Protokoll konnte nicht gelöscht werden.");
        const button = $("protocolDelete");
        if (button) button.disabled = false;
      }
    });
  }

  function showProtocolEditor(protocol) {
    content.innerHTML = `
      <section class="panel">
        <h2>Protokoll bearbeiten</h2>

        <form id="protocolEditForm">
          <label class="field">Titel
            <input id="protocolEditTitle"
              type="text"
              maxlength="200"
              required
              value="${esc(protocol.title)}">
          </label>

          <label class="field">Protokolltext
            <textarea id="protocolEditContent"
              required
              rows="16"
              style="width:100%; min-height:300px; resize:vertical;">${esc(protocol.content)}</textarea>
          </label>

          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="submit" class="gold-button" id="protocolSaveEdit">
              Änderungen speichern
            </button>

            <button type="button" class="outline-button" id="protocolCancelEdit">
              Abbrechen
            </button>
          </div>

          <p id="protocolEditMessage" class="subtle" aria-live="polite"></p>
        </form>
      </section>
    `;

    $("protocolCancelEdit")?.addEventListener("click", () => {
      showProtocolDetail(protocol);
    });

    $("protocolEditForm")?.addEventListener("submit", async event => {
      event.preventDefault();

      const title = $("protocolEditTitle")?.value.trim();
      const text = $("protocolEditContent")?.value.trim();
      const button = $("protocolSaveEdit");
      const message = $("protocolEditMessage");

      if (!title || !text) {
        if (message) message.textContent = "Bitte Titel und Protokolltext ausfüllen.";
        return;
      }

      try {
        if (button) button.disabled = true;
        if (message) message.textContent = "Änderungen werden gespeichert…";

        await rpc("update_protocol", {
          target_protocol: protocol.id,
          p_title: title,
          p_content: text
        });

        const { data, error } = await db.from("protocols")
          .select("id,title,content,created_by,created_at,updated_by,updated_at,created_by_name,updated_by_name")
          .eq("id", protocol.id)
          .single();

        if (error) throw error;

        const index = protocols.findIndex(item => item.id === protocol.id);
        if (index >= 0) protocols[index] = data;

        alert("Das Protokoll wurde aktualisiert.");
        showProtocolDetail(data);
      } catch (error) {
        if (message) message.textContent =
          error.message || "Die Änderungen konnten nicht gespeichert werden.";

        if (button) button.disabled = false;
      }
    });
  }

  showProtocolList();
}

/* APP STARTEN */
init();
