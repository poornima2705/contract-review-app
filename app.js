(function () {
  var WEBHOOK_URL = "https://pmexplor.app.n8n.cloud/webhook-test/e1704274-5d1d-49ff-b121-7ab8e523f89c";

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
  var currentFile = null;
  var sendBtn = form.querySelector("button[type=submit]");

  function showError(text) {
    fileError.textContent = text;
    fileError.hidden = !text;
  }

  function formatSize(bytes) {
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  function loadFile(file) {
    if (!file) return;
    var isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isPdf) {
      showError("That file isn't a PDF. Please choose a PDF contract.");
      return;
    }
    showError("");
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentFile = file;
    currentUrl = URL.createObjectURL(file);
    frame.src = currentUrl;
    badge.textContent = "PDF · " + formatSize(file.size);
    badge.hidden = false;
    headerFile.textContent = file.name;
    dropzone.hidden = true;
    viewer.hidden = false;
    clearBtn.hidden = false;
    replaceBtn.hidden = false;
  }

  function clearFile() {
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = null;
    currentFile = null;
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

  function addMessage(text, who) {
    var div = document.createElement("div");
    div.className = "msg " + who;
    div.textContent = text;
    messages.appendChild(div);
    messages.scrollTop = messages.scrollHeight;
    return div;
  }

  // Render an assistant reply: response, then citations and reasoning beneath it
  function addAnswer(data) {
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

    messages.appendChild(div);
    messages.scrollTop = messages.scrollHeight;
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
    sendBtn.disabled = busy;
    input.disabled = busy;
    if (!busy) input.focus();
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text) return;

    addMessage(text, "user");
    input.value = "";

    if (!currentFile) {
      addMessage("Please upload a contract PDF first, then ask your question again.", "bot");
      return;
    }

    var body = new FormData();
    body.append("file", currentFile, currentFile.name);
    body.append("message", text);

    var pending = addMessage("Reviewing the contract\u2026", "bot");
    pending.classList.add("pending");
    setBusy(true);

    fetch(WEBHOOK_URL, { method: "POST", body: body })
      .then(function (res) {
        if (!res.ok) throw new Error("Request failed (" + res.status + ")");
        return res.text();
      })
      .then(function (txt) {
        var data = normalize(txt);
        pending.remove();
        addAnswer(data);
      })
      .catch(function (err) {
        pending.remove();
        addMessage("Sorry, I couldn't get an answer from the review service. " + err.message, "bot");
      })
      .then(function () {
        setBusy(false);
      });
  });
})();
