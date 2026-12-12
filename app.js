(function () {
  var config = window.APP_CONFIG || {}; // set in config.js
  var INGEST_URL = config.INGEST_WEBHOOK_URL;
  var CHAT_URL = config.CHAT_WEBHOOK_URL;

  var dropzone = document.getElementById("dropzone");
  var fileInput = document.getElementById("file-input");
  var fileError = document.getElementById("file-error");
  var viewer = document.getElementById("viewer");
  var frame = document.getElementById("pdf-frame");
  var badge = document.getElementById("file-badge");
  var headerFile = document.getElementById("header-file");
  var clearBtn = document.getElementById("clear-btn");
  var replaceBtn = document.getElementById("replace-btn");
  var form = document.getElementById("chat-form");
  var input = document.getElementById("chat-input");
  var messages = document.getElementById("messages");

  var currentUrl = null;
  var contractName = "Untitled contract"; // name of the loaded contract
  var threadName = null;                  // contract the visible chat belongs to
  var indexStatus = document.getElementById("index-status");
  var indexing = false; // a PDF is being ingested
  var indexed = false;  // the shown PDF was ingested successfully
  var chatBusy = false; // waiting for a chat reply
  var sendBtn = form.querySelector("button[type=submit]");

  function post(url, body) {
    if (!url) return Promise.reject(new Error("Webhook URL is missing from config.js"));
    return fetch(url, { method: "POST", body: body });
  }

  function showError(text) {
    fileError.textContent = text;
    fileError.hidden = !text;
  }

  function formatSize(bytes) {
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  // Chat is usable only once the contract is indexed and no reply is pending
  function updateChat() {
    var disabled = !indexed || chatBusy;
    sendBtn.disabled = disabled;
    input.disabled = disabled;
  }

  function setIndexing(busy) {
    indexing = busy;
    indexStatus.hidden = !busy;
    clearBtn.hidden = busy || !currentUrl;
    replaceBtn.hidden = busy || !currentUrl;
  }

  function ingest(file) {
    var body = new FormData();
    body.append("data", file, file.name);

    indexed = false;
    setIndexing(true);
    updateChat();

    post(INGEST_URL, body)
      .then(function (res) {
        if (!res.ok) throw new Error("Request failed (" + res.status + ")");
        indexed = true;
        showError("");
      })
      .catch(function (err) {
        showError("Couldn't index this contract. " + err.message + ". Click Replace to upload it again.");
      })
      .then(function () {
        setIndexing(false);
        updateChat();
        if (indexed) input.focus();
      });
  }

  function nameFromFile(file) {
    return file.name.replace(/\.[^.]*$/, "").trim() || "Untitled contract";
  }

  // When a different contract is loaded, swap the chat to that contract's saved messages
  function showThread(name) {
    if (name === threadName) return;
    threadName = name;
    while (messages.children.length > 1) messages.lastChild.remove(); // keep the greeting
    var greeting = messages.firstElementChild;

    window.ChatHistory.fetchMessages(name).then(function (rows) {
      if (threadName !== name) return;
      var saved = document.createDocumentFragment();
      window.ChatHistory.renderRows(rows, saved);
      messages.insertBefore(saved, greeting.nextSibling);
      messages.scrollTop = messages.scrollHeight;
    }).catch(function (err) {
      console.warn("Could not load earlier messages:", err.message);
    });
  }

  function loadFile(file) {
    if (!file) return;
    // The backend holds one contract at a time, so never run two uploads at once
    if (indexing) {
      showError("Please wait for the current contract to finish indexing.");
      return;
    }
    var isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isPdf) {
      showError("That file isn't a PDF. Please choose a PDF contract.");
      return;
    }
    showError("");
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = URL.createObjectURL(file);
    frame.src = currentUrl;
    badge.textContent = "PDF · " + formatSize(file.size);
    badge.hidden = false;
    headerFile.textContent = file.name;
    contractName = nameFromFile(file);
    showThread(contractName);
    dropzone.hidden = true;
    viewer.hidden = false;
    ingest(file);
  }

  function clearFile() {
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = null;
    indexed = false;
    updateChat();
    frame.removeAttribute("src");
    fileInput.value = "";
    viewer.hidden = true;
    dropzone.hidden = false;
    clearBtn.hidden = true;
    replaceBtn.hidden = true;
    badge.hidden = true;
    headerFile.textContent = "";
    showError("");
  }

  fileInput.addEventListener("change", function () {
    loadFile(fileInput.files[0]);
    fileInput.value = "";
  });
  clearBtn.addEventListener("click", clearFile);

  // Drag and drop works on the whole contract panel, including when a PDF is shown
  var panel = document.querySelector(".contract-panel");
  ["dragenter", "dragover"].forEach(function (evt) {
    panel.addEventListener(evt, function (e) {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
  });
  ["dragleave", "drop"].forEach(function (evt) {
    panel.addEventListener(evt, function (e) {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    });
  });
  panel.addEventListener("drop", function (e) {
    loadFile(e.dataTransfer.files[0]);
  });

  // container is the live chat unless history is drawing into its own
  function addMessage(text, who, container) {
    var target = container || messages;
    var div = document.createElement("div");
    div.className = "msg " + who;
    div.textContent = text;
    target.appendChild(div);
    target.scrollTop = target.scrollHeight;
    return div;
  }

  // Render an assistant reply: response, then citations and reasoning beneath it
  function addAnswer(data, container) {
    var target = container || messages;
    var div = document.createElement("div");
    div.className = "msg bot";

    var main = document.createElement("div");
    main.textContent = data.response;
    div.appendChild(main);

    if (data.citation.length) {
      var cites = document.createElement("div");
      cites.className = "answer-section";
      var h = document.createElement("div");
      h.className = "answer-label";
      h.textContent = "Citations";
      cites.appendChild(h);
      data.citation.forEach(function (c) {
        var q = document.createElement("blockquote");
        q.className = "citation";
        q.textContent = c;
        cites.appendChild(q);
      });
      div.appendChild(cites);
    }

    if (data.reasoning) {
      var why = document.createElement("div");
      why.className = "answer-section";
      var rh = document.createElement("div");
      rh.className = "answer-label";
      rh.textContent = "Reasoning";
      var rt = document.createElement("div");
      rt.className = "reasoning";
      rt.textContent = data.reasoning;
      why.appendChild(rh);
      why.appendChild(rt);
      div.appendChild(why);
    }

    target.appendChild(div);
    target.scrollTop = target.scrollHeight;
  }

  // Accept the documented object, or n8n wrapping it in an array / a JSON string
  function normalize(raw) {
    var d = raw;
    if (typeof d === "string") d = JSON.parse(d);
    if (Array.isArray(d)) d = d[0];
    if (d && typeof d.output === "string") d = JSON.parse(d.output);
    if (!d || typeof d.response !== "string") throw new Error("Unexpected response format");
    return {
      response: d.response,
      citation: Array.isArray(d.citation) ? d.citation.map(String) : [],
      reasoning: typeof d.reasoning === "string" ? d.reasoning : ""
    };
  }

  function setBusy(busy) {
    chatBusy = busy;
    updateChat();
    if (!input.disabled) input.focus();
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text) return;

    addMessage(text, "user");
    input.value = "";

    if (!indexed) {
      addMessage("Please upload a contract PDF first, then ask your question again.", "bot");
      return;
    }

    var body = new FormData();
    body.append("message", text);

    var askedAbout = contractName; // the file may be replaced before the reply arrives
    var pending = addMessage("Reviewing the contract\u2026", "bot");
    pending.classList.add("pending");
    setBusy(true);

    post(CHAT_URL, body)
      .then(function (res) {
        if (!res.ok) throw new Error("Request failed (" + res.status + ")");
        return res.text();
      })
      .then(function (txt) {
        var data = normalize(txt);
        pending.remove();
        if (threadName === askedAbout) addAnswer(data);
        window.ChatHistory.save(askedAbout, text, data);
      })
      .catch(function (err) {
        pending.remove();
        addMessage("Sorry, I couldn't get an answer from the review service. " + err.message, "bot");
      })
      .then(function () {
        setBusy(false);
      });
  });

  window.ChatUI = { addMessage: addMessage, addAnswer: addAnswer };
  updateChat();
})();
