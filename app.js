```javascript
/* =========================================================
   RIVIERA – MITGLIEDERPORTAL
   Neues Rang-, Rechte- und Aufgabenverwaltungssystem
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
  ["main_storage.move", "Ein- und auslagern", "Hauptlager"],
  ["main_storage.items.remove", "Items entfernen", "Hauptlager"],
  ["main_storage.logs.delete", "Protokolleinträge löschen", "Hauptlager"],
  ["main_storage.logs.clear", "Gesamten Verlauf löschen", "Hauptlager"],

  ["leader_storage.view", "Leaderlager ansehen", "Leaderlager"],
  ["leader_storage.items", "Items hinzufügen", "Leaderlager"],
  ["leader_storage.move", "Ein- und auslagern", "Leaderlager"],
  ["leader_storage.items.remove", "Items entfernen", "Leaderlager"],
  ["leader_storage.logs.delete", "Protokolleinträge löschen", "Leaderlager"],
  ["leader_storage.logs.clear", "Gesamten Verlauf löschen", "Leaderlager"],

  ["weapon_storage.view", "Waffenlager ansehen", "Waffenlager"],
  ["weapon_storage.items", "Items hinzufügen", "Waffenlager"],
  ["weapon_storage.move", "Ein- und auslagern", "Waffenlager"],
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
  const message = $("authMessage");

  if (!username || !password) {
    msg("Bitte Benutzername und Passwort eingeben.", "authMessage");
    return;
  }

  if (message) message.textContent = "Bitte warten…";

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
}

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
}              <th>Quote</th>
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
      <p class="subtle">Die neuesten Einträge stehen oben.</p>

      ${events.map(event => {
        const ids = participantsByEvent.get(event.id) || [];

        return `
          <article class="collection-history-item">
            <div class="row-between">
              <h3>${esc(event.item_name)}</h3>
              <strong>${Number(event.quantity).toLocaleString("de-DE")} Stück</strong>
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

            ${mayDelete
              ? `<button class="outline-button small danger delete-collection-event"
                  data-id="${event.id}" data-item="${esc(event.item_name)}">
                  Diese Abgabe löschen
                </button>`
              : ""}
          </article>
        `;
      }).join("") || '<p class="subtle">Bisher wurden keine Abgaben eingetragen.</p>'}
    </section>
  `;

  $("collectionSelectAll")?.addEventListener("click", () => {
    content.querySelectorAll('input[name="collectionMember"]')
      .forEach(input => input.checked = true);
  });

  $("collectionSelectNone")?.addEventListener("click", () => {
    content.querySelectorAll('input[name="collectionMember"]')
      .forEach(input => input.checked = false);
  });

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

  $("resetCollectionQuotes")?.addEventListener("click", async () => {
    if (!confirmAction(
      "Die Quoten aller aktiven Mitglieder auf 0 % zurücksetzen?\n\n" +
      "Die bisherige Abgabenhistorie bleibt erhalten. Ab jetzt beginnt die neue Berechnungsperiode."
    )) return;

    try {
      await rpc("reset_collection_quotes");
      alert("Die Quoten wurden zurückgesetzt. Die Abgabenhistorie bleibt erhalten.");
      await renderCollection(content);
    } catch (error) {
      showError(error);
    }
  });

  $("collectionForm")?.addEventListener("submit", async event => {
    event.preventDefault();

    const itemName = $("collectionItem")?.value.trim();
    const quantity = Number($("collectionQuantity")?.value);

    const memberIds = [
      ...content.querySelectorAll('input[name="collectionMember"]:checked')
    ].map(input => input.value);

    if (!itemName) return alert("Bitte eingeben, was abgegeben wurde.");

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
      if (message) message.textContent = "Abgabe wird gespeichert…";

      await rpc("create_collection_event", {
        p_item_name: itemName,
        p_quantity: quantity,
        p_member_ids: memberIds
      });

      await renderCollection(content);
      msg("Abgabe erfolgreich gespeichert.");
    } catch (error) {
      if (message) message.textContent = error.message;
      if (button) button.disabled = false;
    }
  });
}

/* =========================================================
   PROTOKOLLE
   ========================================================= */

async function renderProtocols(content) {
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
    const { data, error } = await db.from("protocols")
      .select("id,title,content,created_by,created_at,updated_by,updated_at,created_by_name,updated_by_name")
      .order("created_at", { ascending: false });

    if (error) throw error;
    protocols = data || [];
  }

  function showList() {
    content.innerHTML = `
      ${mayCreate ? `
        <section class="panel">
          <h2>Neues Protokoll erstellen</h2>

          <form id="protocolCreateForm">
            <label class="field">
              Titel
              <input id="protocolTitle" maxlength="200" required>
            </label>

            <label class="field">
              Protokolltext
              <textarea id="protocolContent" rows="12" required
                style="width:100%;min-height:220px;resize:vertical;"></textarea>
            </label>

            <button type="submit" class="gold-button" id="protocolCreateButton">
              Protokoll speichern
            </button>

            <p id="protocolCreateMessage" class="subtle"></p>
          </form>
        </section>
      ` : ""}

      <section class="panel">
        <h2>Gespeicherte Protokolle</h2>

        ${!canRead
          ? '<p class="subtle">Du kannst Protokolle erstellen, aber nicht ansehen.</p>'
          : protocols.length
            ? protocols.map(protocol => `
                <article class="protocol-list-item"
                  style="padding:14px;margin:10px 0;border:1px solid rgba(212,175,55,.25);border-radius:10px;">
                  <div class="toolbar" style="justify-content:space-between;">
                    <div>
                      <h3>${esc(protocol.title)}</h3>

                      <div class="subtle">
                        Erstellt von ${esc(protocol.created_by_name || "Unbekannt")}
                        · ${formatDateTime(protocol.created_at)}
                      </div>

                      ${protocol.updated_at
                        ? `<div class="subtle">
                            Bearbeitet von ${esc(protocol.updated_by_name || "Unbekannt")}
                            · ${formatDateTime(protocol.updated_at)}
                          </div>`
                        : ""}
                    </div>

                    <button class="gold-button small open-protocol"
                      data-id="${protocol.id}">
                      Protokoll öffnen
                    </button>
                  </div>
                </article>
              `).join("")
            : '<p class="subtle">Es wurden noch keine Protokolle erstellt.</p>'
        }
      </section>
    `;

    $("protocolCreateForm")?.addEventListener("submit", async event => {
      event.preventDefault();

      const title = $("protocolTitle").value.trim();
      const text = $("protocolContent").value.trim();

      if (!title || !text) {
        return alert("Bitte Titel und Text eingeben.");
      }

      const button = $("protocolCreateButton");
      const message = $("protocolCreateMessage");

      try {
        button.disabled = true;
        message.textContent = "Protokoll wird gespeichert…";

        await rpc("create_protocol", {
          p_title: title,
          p_content: text
        });

        await reloadProtocols();
        showList();
      } catch (error) {
        message.textContent = error.message;
        button.disabled = false;
      }
    });

    content.querySelectorAll(".open-protocol").forEach(button => {
      button.onclick = () => {
        const protocol = protocols.find(item => item.id === button.dataset.id);
        if (protocol) showDetail(protocol);
      };
    });
  }

  async function reloadProtocols() {
    const { data, error } = await db.from("protocols")
      .select("id,title,content,created_by,created_at,updated_by,updated_at,created_by_name,updated_by_name")
      .order("created_at", { ascending: false });

    if (error) throw error;
    protocols = data || [];
  }

  function showDetail(protocol) {
    content.innerHTML = `
      <section class="panel">
        <div class="toolbar" style="justify-content:space-between;">
          <button class="outline-button" id="protocolBack">
            ← Zurück zu allen Protokollen
          </button>

          <div class="button-row">
            ${mayEdit
              ? '<button class="gold-button small" id="protocolEdit">Bearbeiten</button>'
              : ""}

            ${mayDelete
              ? '<button class="outline-button danger small" id="protocolDelete">Löschen</button>'
              : ""}
          </div>
        </div>

        <h2>${esc(protocol.title)}</h2>

        <div class="subtle">
          Erstellt von ${esc(protocol.created_by_name || "Unbekannt")}
          · ${formatDateTime(protocol.created_at)}
        </div>

        ${protocol.updated_at
          ? `<div class="subtle">
              Zuletzt bearbeitet von ${esc(protocol.updated_by_name || "Unbekannt")}
              · ${formatDateTime(protocol.updated_at)}
            </div>`
          : ""}

        <div class="protocol-full-text"
          style="margin-top:20px;padding:16px;border:1px solid rgba(212,175,55,.25);border-radius:10px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:70vh;overflow-y:auto;line-height:1.6;">
          ${esc(protocol.content)}
        </div>
      </section>
    `;

    $("protocolBack").onclick = showList;

    $("protocolEdit")?.addEventListener("click", () => {
      showEditor(protocol);
    });

    $("protocolDelete")?.addEventListener("click", async () => {
      if (!confirmAction(
        `Protokoll "${protocol.title}" wirklich löschen?`
      )) return;

      try {
        await rpc("delete_protocol", {
          target_protocol: protocol.id
        });

        await reloadProtocols();
        showList();
      } catch (error) {
        showError(error);
      }
    });
  }

  function showEditor(protocol) {
    content.innerHTML = `
      <section class="panel">
        <h2>Protokoll bearbeiten</h2>

        <form id="protocolEditForm">
          <label class="field">
            Titel
            <input id="protocolEditTitle" maxlength="200"
              value="${esc(protocol.title)}" required>
          </label>

          <label class="field">
            Protokolltext
            <textarea id="protocolEditContent" rows="16"
              style="width:100%;min-height:300px;resize:vertical;"
              required>${esc(protocol.content)}</textarea>
          </label>

          <div class="button-row">
            <button class="gold-button" type="submit" id="protocolSaveEdit">
              Änderungen speichern
            </button>

            <button class="outline-button" type="button" id="protocolCancelEdit">
              Abbrechen
            </button>
          </div>

          <p id="protocolEditMessage" class="subtle"></p>
        </form>
      </section>
    `;

    $("protocolCancelEdit").onclick = () => showDetail(protocol);

    $("protocolEditForm").onsubmit = async event => {
      event.preventDefault();

      const title = $("protocolEditTitle").value.trim();
      const text = $("protocolEditContent").value.trim();

      if (!title || !text) {
        return alert("Bitte Titel und Text eingeben.");
      }

      const button = $("protocolSaveEdit");
      const message = $("protocolEditMessage");

      try {
        button.disabled = true;
        message.textContent = "Änderungen werden gespeichert…";

        await rpc("update_protocol", {
          target_protocol: protocol.id,
          p_title: title,
          p_content: text
        });

        await reloadProtocols();

        const updated = protocols.find(item => item.id === protocol.id);
        if (updated) showDetail(updated);
      } catch (error) {
        message.textContent = error.message;
        button.disabled = false;
      }
    };
  }

  showList();
}

/* =========================================================
   APP STARTEN
   ========================================================= */

init();
