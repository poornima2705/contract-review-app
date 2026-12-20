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

  var INGEST_TIMEOUT_MS = 180000;
  var CHAT_TIMEOUT_MS = 120000;

  var currentUrl = null;
  var threadRequest = 0; // identifies the latest history load for the chat
  var contractName = "Untitled contract"; // name of the loaded contract
  var threadName = null;                  // contract the visible chat belongs to
  var threadFailed = false;               // its saved messages could not be loaded
  var indexStatus = document.getElementById("index-status");
  var indexing = false; // a PDF is being ingested
  var indexed = false;  // the shown PDF was ingested successfully
  var chatBusy = false; // waiting for a chat reply
  var sendBtn = form.querySelector("button[type=submit]");

  // Resolves to { ok, status, text }. Gives up after timeoutMs so the app never stays locked.
  function post(url, body, timeoutMs) {
    if (!url) return Promise.reject(new Error("Webhook URL is missing from config.js"));
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    return fetch(url, { method: "POST", body: body, signal: controller.signal })
      .then(function (res) {
        return res.text().then(function (text) {
          return { ok: res.ok, status: res.status, text: text };
        });
      })
      .catch(function (err) {
        if (err.name === "AbortError") throw new Error("The request timed out");
        throw err;
      })
      .finally(function () { clearTimeout(timer); });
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

    var locked = indexing || chatBusy; // the contract must not change right now
    clearBtn.hidden = locked || !currentUrl;
    replaceBtn.hidden = locked || !currentUrl;
    fileInput.disabled = locked;
    fileInput.tabIndex = currentUrl ? -1 : 0; // with a PDF shown, Replace is the tab stop
  }

  function setIndexing(busy) {
    indexing = busy;
    indexStatus.hidden = !busy;
    updateChat();
  }

  function ingest(file) {
    var body = new FormData();
    body.append("data", file, file.name);

    indexed = false;
    setIndexing(true);
    updateChat();

    post(INGEST_URL, body, INGEST_TIMEOUT_MS)
      .then(function (res) {
        if (!res.ok) throw new Error("Request failed (" + res.status + ")");
        indexed = true;
        showError("");
      })
      .catch(function (err) {
        showError(err.message === "The request timed out"
          ? "Indexing is taking longer than expected and may still be running. Wait a few minutes before uploading again."
          : "Couldn't index this contract. " + err.message + ". Click Replace to upload it again.");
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

  // Name plus a short content hash, so different files with the same name keep separate chats
  function contractKey(file) {
    return file.arrayBuffer()
      .then(function (buffer) { return crypto.subtle.digest("SHA-256", buffer); })
      .then(function (digest) {
        return Array.from(new Uint8Array(digest).slice(0, 4), function (byte) {
          return byte.toString(16).padStart(2, "0");
        }).join("");
      })
      .catch(function () { return file.size + "-" + file.lastModified; }) // hashing unavailable
      .then(function (id) { return nameFromFile(file) + " #" + id; });
  }

  // When a different contract is loaded, swap the chat to that contract's saved messages
  function showThread(name) {
    if (name === threadName && !threadFailed) return;
    threadName = name;
    threadFailed = false;
    var request = ++threadRequest;
    while (messages.children.length > 1) messages.lastChild.remove(); // keep the greeting
    var greeting = messages.firstElementChild;

    window.ChatHistory.fetchMessages(name).then(function (rows) {
      if (request !== threadRequest) return;
      var saved = document.createDocumentFragment();
      window.ChatHistory.renderRows(rows, saved);
      messages.setAttribute("aria-live", "off"); // don't read old messages aloud
      setTimeout(function () { messages.setAttribute("aria-live", "polite"); }, 100);
      messages.insertBefore(saved, greeting.nextSibling);
      messages.scrollTop = messages.scrollHeight;
    }).catch(function (err) {
      console.warn("Could not load earlier messages:", err.message);
      if (request !== threadRequest) return;
      threadFailed = true;
      addMessage("I couldn't load earlier messages for this contract. Upload it again to retry.", "bot");
    });
  }

  function loadFile(file) {
    if (!file) return;
    // The backend holds one contract at a time, so never run two uploads at once
    if (indexing) {
      showError("Please wait for the current contract to finish indexing.");
      return;
    }
    if (chatBusy) {
      showError("Please wait for the reply before changing the contract.");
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
    dropzone.hidden = true;
    viewer.hidden = false;
    indexed = false;
    setIndexing(true); // locks the contract while it is hashed and indexed
    contractKey(file).then(function (key) {
      contractName = key;
      showThread(key);
      ingest(file);
    });
  }

  function clearFile() {
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = null;
    indexed = false;
    updateChat(); // also hides Replace and Remove
    frame.removeAttribute("src");
    fileInput.value = "";
    viewer.hidden = true;
    dropzone.hidden = false;
    badge.hidden = true;
    headerFile.textContent = "";
    showError("");
  }

  fileInput.addEventListener("change", function () {
    loadFile(fileInput.files[0]);
    fileInput.value = "";
  });
  clearBtn.addEventListener("click", clearFile);
  replaceBtn.addEventListener("click", function () { fileInput.click(); });

  // Drag and drop works on the whole contract panel, including when a PDF is shown
  var panel = document.querySelector(".contract-panel");
  document.addEventListener("dragenter", function () { frame.style.pointerEvents = "none"; });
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
  // A file dropped outside the panel would otherwise open in place of the app
  function keepBrowserFromOpening(e) {
    if (e.dataTransfer.types.indexOf("Files") !== -1) e.preventDefault();
  }
  // The preview iframe swallows drag events, so switch it off while something is dragged
  document.addEventListener("dragover", function (e) {
    frame.style.pointerEvents = "none";
    keepBrowserFromOpening(e);
  });
  document.addEventListener("dragleave", function (e) {
    if (!e.relatedTarget) frame.style.pointerEvents = "";
  });
  document.addEventListener("drop", function (e) {
    frame.style.pointerEvents = "";
    keepBrowserFromOpening(e);
  });
  document.addEventListener("dragend", function () { frame.style.pointerEvents = ""; });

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
  function parseJson(text) {
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new Error("Unexpected response format");
    }
  }

  function citationText(c) {
    if (typeof c === "string") return c;
    var parts = c && [c.clause, c.text].filter(Boolean);
    return parts && parts.length ? parts.join(": ") : JSON.stringify(c);
  }

  function normalize(raw) {
    var d = raw;
    if (typeof d === "string") d = parseJson(d);
    if (typeof d === "string") d = parseJson(d); // JSON that was encoded twice
    if (Array.isArray(d)) d = d[0];
    if (d && typeof d.output === "string") d = parseJson(d.output);
    else if (d && d.output && typeof d.output === "object") d = d.output;
    if (!d || typeof d.response !== "string") throw new Error("Unexpected response format");
    return {
      response: d.response,
      citation: Array.isArray(d.citation) ? d.citation.map(citationText) : [],
      reasoning: typeof d.reasoning === "string" ? d.reasoning : ""
    };
  }

  function setBusy(busy) {
    chatBusy = busy;
    updateChat();
    if (!busy) showError("");
    if (!input.disabled) input.focus();
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || !indexed) return;

    addMessage(text, "user");
    input.value = "";

    var body = new FormData();
    body.append("message", text);

    var askedAbout = contractName; // the file may be replaced before the reply arrives
    var pending = addMessage("Reviewing the contract\u2026", "bot");
    pending.classList.add("pending");
    setBusy(true);

    post(CHAT_URL, body, CHAT_TIMEOUT_MS)
      .then(function (res) {
        if (!res.ok) throw new Error("Request failed (" + res.status + ")");
        return res.text;
      })
      .then(function (txt) {
        var data = normalize(txt);
        pending.remove();
        if (threadName === askedAbout) addAnswer(data);
        window.ChatHistory.save(askedAbout, text, data);
      })
      .catch(function (err) {
        pending.remove();
        if (threadName === askedAbout) {
          addMessage("Sorry, I couldn't get an answer from the review service. " + err.message, "bot");
        }
      })
      .then(function () {
        setBusy(false);
      });
  });

  window.ChatUI = { addMessage: addMessage, addAnswer: addAnswer };
  updateChat();
})();
