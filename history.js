// Saving and reading chat history, and the "Chat history" dialog.
(function () {
  var ROW_LIMIT = 200;

  var dialog = document.getElementById("history-dialog");
  var title = document.getElementById("history-title");
  var backBtn = document.getElementById("history-back");
  var status = document.getElementById("history-status");
  var announce = document.getElementById("history-announce");
  var errorBox = document.getElementById("history-error");
  var list = document.getElementById("history-list");
  var thread = document.getElementById("history-thread");

  var pendingSaves = Promise.resolve(); // lets history wait for an in-flight save
  var viewId = 0;                       // ignores results from an abandoned view
  var retry = null;

  // Never throws and never blocks the chat: failures are only logged
  function save(contractName, question, answer) {
    var insert = window.DB.insert("chat_messages", {
      contract_name: contractName,
      question: question,
      response: answer.response,
      citation: answer.citation.length ? answer.citation : null,
      reasoning: answer.reasoning || null
    }).catch(function (err) {
      console.warn("Chat message was not saved:", err.message);
    });
    pendingSaves = Promise.all([pendingSaves, insert]);
  }

  // The latest rows for one contract, returned oldest first
  function fetchMessages(contractName) {
    return pendingSaves.then(function () {
      return window.DB.select("chat_messages", {
        select: "question,response,citation,reasoning,created_at",
        contract_name: "eq." + contractName,
        order: "created_at.desc",
        limit: String(ROW_LIMIT)
      });
    }).then(function (rows) { return rows.reverse(); });
  }

  function addNote(container, text) {
    var note = document.createElement("p");
    note.className = "history-note";
    note.textContent = text;
    container.appendChild(note);
  }

  // Draw saved rows with the same components as the live chat
  function renderRows(rows, container) {
    if (rows.length >= ROW_LIMIT) addNote(container, "Showing the latest " + ROW_LIMIT + " questions.");
    rows.forEach(function (row) {
      window.ChatUI.addMessage(row.question, "user", container);
      window.ChatUI.addAnswer({
        response: row.response,
        citation: Array.isArray(row.citation) ? row.citation.map(String) : [],
        reasoning: row.reasoning || ""
      }, container);
    });
  }

  function show(parts) {
    status.hidden = !parts.loading;
    errorBox.hidden = !parts.error;
    list.hidden = !parts.list;
    thread.hidden = !parts.thread;
  }

  // Loading, then either render the result or offer a retry
  function load(promise, render, again) {
    var id = ++viewId;
    show({ loading: true });
    announce.textContent = "Loading chat history";
    promise.then(function (result) {
      if (id === viewId) render(result);
    }).catch(function (err) {
      if (id !== viewId) return;
      console.warn("Could not load chat history:", err.message);
      retry = again;
      announce.textContent = ""; // the error message announces itself
      show({ error: true });
    });
  }

  function formatTime(iso) {
    return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  }

  function openList() {
    title.textContent = "Chat history";
    backBtn.hidden = true;
    var rows = pendingSaves.then(function () {
      return window.DB.select("chat_contracts", {
        select: "contract_name,question_count,last_message_at",
        order: "last_message_at.desc",
        limit: String(ROW_LIMIT)
      });
    });
    load(rows, renderList, openList);
  }

  function renderList(contracts) {
    list.textContent = "";
    if (!contracts.length) {
      var empty = document.createElement("p");
      empty.className = "history-empty";
      empty.textContent = "No chat history yet";
      list.appendChild(empty);
    }
    contracts.forEach(function (c) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "history-item";

      var name = document.createElement("span");
      name.className = "history-name";
      name.textContent = c.contract_name;

      var meta = document.createElement("span");
      meta.className = "history-meta";
      meta.textContent = c.question_count + (Number(c.question_count) === 1 ? " question" : " questions") +
        " · " + formatTime(c.last_message_at);

      btn.appendChild(name);
      btn.appendChild(meta);
      btn.addEventListener("click", function () { openThread(c.contract_name); });
      list.appendChild(btn);
    });
    if (contracts.length >= ROW_LIMIT) addNote(list, "Showing the latest " + ROW_LIMIT + " contracts.");
    show({ list: true });
    announce.textContent = contracts.length
      ? contracts.length + (contracts.length === 1 ? " contract" : " contracts")
      : "No chat history yet";
  }

  function openThread(contractName) {
    title.textContent = contractName;
    backBtn.hidden = false;
    backBtn.focus();
    load(fetchMessages(contractName), function (rows) {
      thread.textContent = "";
      show({ thread: true });
      renderRows(rows, thread);
      thread.scrollTop = 0;
      announce.textContent = "Conversation loaded";
    }, function () { openThread(contractName); });
  }

  document.getElementById("history-open").addEventListener("click", function () {
    dialog.showModal();
    openList();
  });
  var closeBtn = document.getElementById("history-close");
  closeBtn.addEventListener("click", function () { dialog.close(); });
  // Back and Retry hide themselves, so move focus to a button that stays visible
  document.getElementById("history-retry").addEventListener("click", function () {
    closeBtn.focus();
    if (retry) retry();
  });
  backBtn.addEventListener("click", function () {
    closeBtn.focus();
    openList();
  });

  window.ChatHistory = { save: save, fetchMessages: fetchMessages, renderRows: renderRows };
})();
