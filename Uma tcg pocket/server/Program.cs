using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.FileProviders;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://localhost:8080");

var app = builder.Build();

var serverDir = AppContext.BaseDirectory;
// Resolve project root (`Uma tcg pocket`) whether running via `dotnet run` or published exe
var webRoot = Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), ".."));
if (!File.Exists(Path.Combine(webRoot, "index.html")))
{
    webRoot = Path.GetFullPath(Path.Combine(serverDir, "..", "..", "..", ".."));
}
if (!File.Exists(Path.Combine(webRoot, "index.html")))
{
    webRoot = Directory.GetCurrentDirectory();
}

var dbDir = Path.Combine(webRoot, "server");
Directory.CreateDirectory(dbDir);
var dbPath = Path.Combine(dbDir, "uma_tcg.db");
var connString = $"Data Source={dbPath}";

InitDatabase(connString);

// Serve static frontend files from `Uma tcg pocket`
var fileProvider = new PhysicalFileProvider(webRoot);
var contentTypeProvider = new FileExtensionContentTypeProvider();
contentTypeProvider.Mappings[".webp"] = "image/webp";

app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = fileProvider });
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = fileProvider,
    ContentTypeProvider = contentTypeProvider,
    ServeUnknownFileTypes = false
});

// --- Health & Leaderboard ---
app.MapGet("/api/health", () =>
{
    using var conn = OpenDb(connString);
    using var cmd = conn.CreateCommand();
    cmd.CommandText = "SELECT COUNT(*) FROM users";
    var usersCount = Convert.ToInt32(cmd.ExecuteScalar());
    return Results.Ok(new { ok = true, db = "sqlite", dbPath = "server/uma_tcg.db", usersCount });
});

app.MapGet("/api/leaderboard", () =>
{
    using var conn = OpenDb(connString);
    using var cmd = conn.CreateCommand();
    cmd.CommandText = @"
        SELECT u.display_name, u.packs_opened, u.battles_won, u.battles_played,
               (SELECT COUNT(*) FROM user_cards uc WHERE uc.user_id = u.id AND uc.quantity > 0) AS unique_cards,
               (SELECT COALESCE(SUM(quantity), 0) FROM user_cards uc WHERE uc.user_id = u.id) AS total_cards
        FROM users u
        ORDER BY unique_cards DESC, u.battles_won DESC, total_cards DESC
        LIMIT 10";
    var list = new List<object>();
    using var reader = cmd.ExecuteReader();
    while (reader.Read())
    {
        list.Add(new
        {
            username = reader.GetString(0),
            packsOpened = reader.GetInt32(1),
            battlesWon = reader.GetInt32(2),
            battlesPlayed = reader.GetInt32(3),
            uniqueCards = reader.GetInt32(4),
            totalCards = reader.GetInt32(5)
        });
    }
    return Results.Ok(new { ok = true, leaderboard = list });
});

// --- Auth: Register ---
app.MapPost("/api/auth/register", async (HttpRequest req) =>
{
    var body = await JsonSerializer.DeserializeAsync<RegisterRequest>(req.Body, JsonOpts);
    if (body == null || string.IsNullOrWhiteSpace(body.Username) || string.IsNullOrWhiteSpace(body.Password))
        return Results.BadRequest(new { ok = false, error = "Pseudo et mot de passe requis." });

    var username = body.Username.Trim();
    if (username.Length < 3 || username.Length > 24)
        return Results.BadRequest(new { ok = false, error = "Le pseudo doit contenir entre 3 et 24 caractères." });
    if (body.Password.Length < 4)
        return Results.BadRequest(new { ok = false, error = "Le mot de passe doit contenir au moins 4 caractères." });

    using var conn = OpenDb(connString);
    using (var checkCmd = conn.CreateCommand())
    {
        checkCmd.CommandText = "SELECT id FROM users WHERE username = $u COLLATE NOCASE";
        checkCmd.Parameters.AddWithValue("$u", username);
        if (checkCmd.ExecuteScalar() != null)
            return Results.Conflict(new { ok = false, error = "Ce pseudo est déjà utilisé." });
    }

    var (hash, salt) = HashPassword(body.Password);
    var now = DateTime.UtcNow.ToString("O");

    using var tx = conn.BeginTransaction();
    long userId;
    using (var ins = conn.CreateCommand())
    {
        ins.Transaction = tx;
        ins.CommandText = @"
            INSERT INTO users (username, display_name, password_hash, password_salt, packs_opened, battles_played, battles_won, muted, created_at)
            VALUES ($u, $u, $h, $s, $po, $bp, $bw, $m, $c);
            SELECT last_insert_rowid();";
        ins.Parameters.AddWithValue("$u", username);
        ins.Parameters.AddWithValue("$h", hash);
        ins.Parameters.AddWithValue("$s", salt);
        ins.Parameters.AddWithValue("$po", body.InitialStats?.PacksOpened ?? 0);
        ins.Parameters.AddWithValue("$bp", body.InitialStats?.BattlesPlayed ?? 0);
        ins.Parameters.AddWithValue("$bw", body.InitialStats?.BattlesWon ?? 0);
        ins.Parameters.AddWithValue("$m", body.Muted ? 1 : 0);
        ins.Parameters.AddWithValue("$c", now);
        userId = Convert.ToInt64(ins.ExecuteScalar());
    }

    // Seed collection (imported guest collection if provided, otherwise default starter)
    var collection = body.InitialCollection != null && body.InitialCollection.Count > 0
        ? body.InitialCollection
        : DefaultStarterCollection();

    foreach (var kv in collection)
    {
        if (kv.Value <= 0) continue;
        using var cCmd = conn.CreateCommand();
        cCmd.Transaction = tx;
        cCmd.CommandText = "INSERT OR REPLACE INTO user_cards (user_id, card_id, quantity) VALUES ($uid, $cid, $qty)";
        cCmd.Parameters.AddWithValue("$uid", userId);
        cCmd.Parameters.AddWithValue("$cid", kv.Key);
        cCmd.Parameters.AddWithValue("$qty", kv.Value);
        cCmd.ExecuteNonQuery();
    }

    var deck = body.InitialDeck != null && body.InitialDeck.Count > 0
        ? body.InitialDeck.Take(20).ToList()
        : DefaultStarterDeck();
    var decksJson = body.InitialDecks != null && body.InitialDecks.Count > 0
        ? JsonSerializer.Serialize(body.InitialDecks.Take(8).ToList())
        : JsonSerializer.Serialize(new[] { new { id = "deck-starter", name = "Écurie Départ", icon = "🐴", cards = deck } });
    var activeDeckId = !string.IsNullOrWhiteSpace(body.InitialActiveDeckId) ? body.InitialActiveDeckId : "deck-starter";

    using (var dCmd = conn.CreateCommand())
    {
        dCmd.Transaction = tx;
        dCmd.CommandText = "INSERT OR REPLACE INTO user_decks (user_id, deck_json, decks_json, active_deck_id, updated_at) VALUES ($uid, $dj, $dsj, $aid, $now)";
        dCmd.Parameters.AddWithValue("$uid", userId);
        dCmd.Parameters.AddWithValue("$dj", JsonSerializer.Serialize(deck));
        dCmd.Parameters.AddWithValue("$dsj", decksJson);
        dCmd.Parameters.AddWithValue("$aid", activeDeckId);
        dCmd.Parameters.AddWithValue("$now", now);
        dCmd.ExecuteNonQuery();
    }

    var token = CreateSession(conn, tx, userId);
    tx.Commit();

    var state = LoadUserState(conn, userId);
    return Results.Ok(new
    {
        ok = true,
        token,
        user = new { id = userId, username },
        state
    });
});

// --- Auth: Login ---
app.MapPost("/api/auth/login", async (HttpRequest req) =>
{
    var body = await JsonSerializer.DeserializeAsync<LoginRequest>(req.Body, JsonOpts);
    if (body == null || string.IsNullOrWhiteSpace(body.Username) || string.IsNullOrWhiteSpace(body.Password))
        return Results.BadRequest(new { ok = false, error = "Pseudo et mot de passe requis." });

    using var conn = OpenDb(connString);
    using var cmd = conn.CreateCommand();
    cmd.CommandText = "SELECT id, display_name, password_hash, password_salt FROM users WHERE username = $u COLLATE NOCASE";
    cmd.Parameters.AddWithValue("$u", body.Username.Trim());
    using var reader = cmd.ExecuteReader();
    if (!reader.Read())
        return Results.Unauthorized();

    var userId = reader.GetInt64(0);
    var displayName = reader.GetString(1);
    var hash = reader.GetString(2);
    var salt = reader.GetString(3);
    reader.Close();

    if (!VerifyPassword(body.Password, hash, salt))
        return Results.Json(new { ok = false, error = "Pseudo ou mot de passe incorrect." }, statusCode: 401);

    using var tx = conn.BeginTransaction();
    var token = CreateSession(conn, tx, userId);
    tx.Commit();

    var state = LoadUserState(conn, userId);
    return Results.Ok(new
    {
        ok = true,
        token,
        user = new { id = userId, username = displayName },
        state
    });
});

// --- Auth: Me ---
app.MapGet("/api/auth/me", (HttpRequest req) =>
{
    using var conn = OpenDb(connString);
    var user = Authenticate(conn, req);
    if (user == null) return Results.Json(new { ok = false, error = "Non connecté." }, statusCode: 401);

    var state = LoadUserState(conn, user.Value.Id);
    return Results.Ok(new
    {
        ok = true,
        user = new { id = user.Value.Id, username = user.Value.Username },
        state
    });
});

// --- Auth: Logout ---
app.MapPost("/api/auth/logout", (HttpRequest req) =>
{
    var token = ExtractBearerToken(req);
    if (!string.IsNullOrEmpty(token))
    {
        using var conn = OpenDb(connString);
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "DELETE FROM sessions WHERE token = $t";
        cmd.Parameters.AddWithValue("$t", token);
        cmd.ExecuteNonQuery();
    }
    return Results.Ok(new { ok = true });
});

// --- State Sync (full atomic save) ---
app.MapPut("/api/state", async (HttpRequest req) =>
{
    using var conn = OpenDb(connString);
    var user = Authenticate(conn, req);
    if (user == null) return Results.Json(new { ok = false, error = "Session expirée." }, statusCode: 401);

    var body = await JsonSerializer.DeserializeAsync<StatePayload>(req.Body, JsonOpts);
    if (body == null) return Results.BadRequest(new { ok = false, error = "Données invalides." });

    using var tx = conn.BeginTransaction();

    if (body.Collection != null)
    {
        using var del = conn.CreateCommand();
        del.Transaction = tx;
        del.CommandText = "DELETE FROM user_cards WHERE user_id = $uid";
        del.Parameters.AddWithValue("$uid", user.Value.Id);
        del.ExecuteNonQuery();

        foreach (var kv in body.Collection)
        {
            if (kv.Value <= 0) continue;
            using var ins = conn.CreateCommand();
            ins.Transaction = tx;
            ins.CommandText = "INSERT INTO user_cards (user_id, card_id, quantity) VALUES ($uid, $cid, $qty)";
            ins.Parameters.AddWithValue("$uid", user.Value.Id);
            ins.Parameters.AddWithValue("$cid", kv.Key);
            ins.Parameters.AddWithValue("$qty", kv.Value);
            ins.ExecuteNonQuery();
        }
    }

    if (body.Deck != null || body.Decks != null)
    {
        var deckList = body.Deck?.Take(20).ToList() ?? DefaultStarterDeck();
        var decksJson = body.Decks != null
            ? JsonSerializer.Serialize(body.Decks.Take(8).ToList())
            : JsonSerializer.Serialize(new[] { new { id = "deck-starter", name = "Écurie Départ", icon = "🐴", cards = deckList } });
        var activeDeckId = !string.IsNullOrWhiteSpace(body.ActiveDeckId) ? body.ActiveDeckId : "deck-starter";

        using var dCmd = conn.CreateCommand();
        dCmd.Transaction = tx;
        dCmd.CommandText = "INSERT OR REPLACE INTO user_decks (user_id, deck_json, decks_json, active_deck_id, updated_at) VALUES ($uid, $dj, $dsj, $aid, $now)";
        dCmd.Parameters.AddWithValue("$uid", user.Value.Id);
        dCmd.Parameters.AddWithValue("$dj", JsonSerializer.Serialize(deckList));
        dCmd.Parameters.AddWithValue("$dsj", decksJson);
        dCmd.Parameters.AddWithValue("$aid", activeDeckId);
        dCmd.Parameters.AddWithValue("$now", DateTime.UtcNow.ToString("O"));
        dCmd.ExecuteNonQuery();
    }

    if (body.Stats != null)
    {
        using var uCmd = conn.CreateCommand();
        uCmd.Transaction = tx;
        uCmd.CommandText = @"
            UPDATE users
            SET packs_opened = $po, battles_played = $bp, battles_won = $bw, muted = $m
            WHERE id = $uid";
        uCmd.Parameters.AddWithValue("$po", body.Stats.PacksOpened);
        uCmd.Parameters.AddWithValue("$bp", body.Stats.BattlesPlayed);
        uCmd.Parameters.AddWithValue("$bw", body.Stats.BattlesWon);
        uCmd.Parameters.AddWithValue("$m", body.Muted ? 1 : 0);
        uCmd.Parameters.AddWithValue("$uid", user.Value.Id);
        uCmd.ExecuteNonQuery();
    }

    tx.Commit();
    return Results.Ok(new { ok = true });
});

Console.WriteLine($"Uma Musume TCG Pocket Server actif sur http://localhost:8080/");
Console.WriteLine($"Racine web : {webRoot}");
Console.WriteLine($"Base de donnees SQLite : {dbPath}");

app.Run();

// ==================== Helpers ====================

static SqliteConnection OpenDb(string cs)
{
    var c = new SqliteConnection(cs);
    c.Open();
    using var pragma = c.CreateCommand();
    pragma.CommandText = "PRAGMA foreign_keys = ON;";
    pragma.ExecuteNonQuery();
    return c;
}

static void InitDatabase(string cs)
{
    using var conn = OpenDb(cs);
    using var cmd = conn.CreateCommand();
    cmd.CommandText = @"
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE COLLATE NOCASE,
            display_name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            password_salt TEXT NOT NULL,
            packs_opened INTEGER NOT NULL DEFAULT 0,
            battles_played INTEGER NOT NULL DEFAULT 0,
            battles_won INTEGER NOT NULL DEFAULT 0,
            muted INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS user_cards (
            user_id INTEGER NOT NULL,
            card_id TEXT NOT NULL,
            quantity INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (user_id, card_id),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS user_decks (
            user_id INTEGER PRIMARY KEY,
            deck_json TEXT NOT NULL,
            decks_json TEXT,
            active_deck_id TEXT,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );
    ";
    cmd.ExecuteNonQuery();

    // Migration douce pour les bases existantes sans decks_json / active_deck_id
    foreach (var col in new[] { "decks_json TEXT", "active_deck_id TEXT" })
    {
        try
        {
            using var alter = conn.CreateCommand();
            alter.CommandText = $"ALTER TABLE user_decks ADD COLUMN {col};";
            alter.ExecuteNonQuery();
        }
        catch { /* colonne déjà présente */ }
    }
}

static (string Hash, string Salt) HashPassword(string password)
{
    var saltBytes = RandomNumberGenerator.GetBytes(16);
    var hashBytes = Rfc2898DeriveBytes.Pbkdf2(password, saltBytes, 100_000, HashAlgorithmName.SHA256, 32);
    return (Convert.ToBase64String(hashBytes), Convert.ToBase64String(saltBytes));
}

static bool VerifyPassword(string password, string storedHash, string storedSalt)
{
    var saltBytes = Convert.FromBase64String(storedSalt);
    var hashBytes = Rfc2898DeriveBytes.Pbkdf2(password, saltBytes, 100_000, HashAlgorithmName.SHA256, 32);
    return CryptographicOperations.FixedTimeEquals(hashBytes, Convert.FromBase64String(storedHash));
}

static string CreateSession(SqliteConnection conn, SqliteTransaction tx, long userId)
{
    var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
    var now = DateTime.UtcNow;
    var expires = now.AddDays(30);
    using var cmd = conn.CreateCommand();
    cmd.Transaction = tx;
    cmd.CommandText = "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES ($t, $uid, $c, $e)";
    cmd.Parameters.AddWithValue("$t", token);
    cmd.Parameters.AddWithValue("$uid", userId);
    cmd.Parameters.AddWithValue("$c", now.ToString("O"));
    cmd.Parameters.AddWithValue("$e", expires.ToString("O"));
    cmd.ExecuteNonQuery();
    return token;
}

static string? ExtractBearerToken(HttpRequest req)
{
    if (!req.Headers.TryGetValue("Authorization", out var header)) return null;
    var raw = header.ToString();
    if (raw.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
        return raw.Substring(7).Trim();
    return null;
}

static (long Id, string Username)? Authenticate(SqliteConnection conn, HttpRequest req)
{
    var token = ExtractBearerToken(req);
    if (string.IsNullOrEmpty(token)) return null;

    using var cmd = conn.CreateCommand();
    cmd.CommandText = @"
        SELECT u.id, u.display_name, s.expires_at
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = $t";
    cmd.Parameters.AddWithValue("$t", token);
    using var reader = cmd.ExecuteReader();
    if (!reader.Read()) return null;

    var id = reader.GetInt64(0);
    var name = reader.GetString(1);
    var expiresAt = DateTime.Parse(reader.GetString(2)).ToUniversalTime();
    if (expiresAt < DateTime.UtcNow) return null;
    return (id, name);
}

static object LoadUserState(SqliteConnection conn, long userId)
{
    var collection = new Dictionary<string, int>();
    using (var cCmd = conn.CreateCommand())
    {
        cCmd.CommandText = "SELECT card_id, quantity FROM user_cards WHERE user_id = $uid AND quantity > 0";
        cCmd.Parameters.AddWithValue("$uid", userId);
        using var r = cCmd.ExecuteReader();
        while (r.Read()) collection[r.GetString(0)] = r.GetInt32(1);
    }

    var deck = DefaultStarterDeck();
    List<DeckEntry>? decks = null;
    string? activeDeckId = null;
    using (var dCmd = conn.CreateCommand())
    {
        dCmd.CommandText = "SELECT deck_json, decks_json, active_deck_id FROM user_decks WHERE user_id = $uid";
        dCmd.Parameters.AddWithValue("$uid", userId);
        using var r = dCmd.ExecuteReader();
        if (r.Read())
        {
            var rawDeck = r.IsDBNull(0) ? null : r.GetString(0);
            if (!string.IsNullOrEmpty(rawDeck))
            {
                var parsed = JsonSerializer.Deserialize<List<string>>(rawDeck);
                if (parsed != null) deck = parsed;
            }
            var rawDecks = r.IsDBNull(1) ? null : r.GetString(1);
            if (!string.IsNullOrEmpty(rawDecks))
            {
                decks = JsonSerializer.Deserialize<List<DeckEntry>>(rawDecks, Program.JsonOpts);
            }
            activeDeckId = r.IsDBNull(2) ? null : r.GetString(2);
        }
    }

    int packsOpened = 0, battlesPlayed = 0, battlesWon = 0;
    bool muted = false;
    using (var uCmd = conn.CreateCommand())
    {
        uCmd.CommandText = "SELECT packs_opened, battles_played, battles_won, muted FROM users WHERE id = $uid";
        uCmd.Parameters.AddWithValue("$uid", userId);
        using var r = uCmd.ExecuteReader();
        if (r.Read())
        {
            packsOpened = r.GetInt32(0);
            battlesPlayed = r.GetInt32(1);
            battlesWon = r.GetInt32(2);
            muted = r.GetInt32(3) != 0;
        }
    }

    return new
    {
        collection,
        deck,
        decks,
        activeDeckId,
        stats = new { packsOpened, battlesPlayed, battlesWon },
        muted
    };
}

static Dictionary<string, int> DefaultStarterCollection() => new()
{
    ["uma-10001"] = 2, ["uma-10002"] = 2, ["uma-10003"] = 2,
    ["uma-10005"] = 2, ["uma-10007"] = 2, ["uma-10011"] = 2,
    ["uma-20047"] = 1, ["uma-20033"] = 1,
    ["uma-10021"] = 2, ["uma-10109"] = 2, ["uma-10022"] = 2
};

static List<string> DefaultStarterDeck() => new()
{
    "uma-10001", "uma-10001", "uma-10002", "uma-10002",
    "uma-10003", "uma-10003", "uma-10005", "uma-10005",
    "uma-10007", "uma-10007", "uma-10011", "uma-10011",
    "uma-20047", "uma-20033",
    "uma-10021", "uma-10021", "uma-10109", "uma-10109",
    "uma-10022", "uma-10022"
};

static partial class Program
{
    public static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };
}

record DeckEntry(string Id, string Name, string Icon, List<string> Cards);
record StatsPayload(int PacksOpened, int BattlesPlayed, int BattlesWon);
record RegisterRequest(string Username, string Password, Dictionary<string, int>? InitialCollection, List<string>? InitialDeck, List<DeckEntry>? InitialDecks, string? InitialActiveDeckId, StatsPayload? InitialStats, bool Muted);
record LoginRequest(string Username, string Password);
record StatePayload(Dictionary<string, int>? Collection, List<string>? Deck, List<DeckEntry>? Decks, string? ActiveDeckId, StatsPayload? Stats, bool Muted);
