// Small client for the Supabase REST API. Row Level Security decides what is allowed.
(function () {
  var config = window.APP_CONFIG || {};
  var TIMEOUT_MS = 10000;

  function request(path, options) {
    if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) {
      return Promise.reject(new Error("Supabase is not configured (config.js is missing)"));
    }
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
    var headers = Object.assign({ apikey: config.SUPABASE_ANON_KEY }, options.headers);

    return fetch(config.SUPABASE_URL + "/rest/v1/" + path, {
      method: options.method,
      headers: headers,
      body: options.body,
      signal: controller.signal
    }).then(function (res) {
      if (!res.ok) throw new Error("Supabase request failed (" + res.status + ")");
      return options.method === "GET" ? res.json() : null;
    }).finally(function () { clearTimeout(timer); });
  }

  window.DB = {
    insert: function (table, row) {
      return request(table, {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify(row)
      });
    },
    // params: PostgREST query, e.g. { select: "a,b", order: "a.desc", limit: "10" }
    select: function (table, params) {
      return request(table + "?" + new URLSearchParams(params).toString(), { method: "GET", headers: {} });
    }
  };
})();
