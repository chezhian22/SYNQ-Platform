require("dotenv").config();
const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const cors = require("cors");
const bodyParser = require("body-parser");
const mysql = require("mysql2");
const multer = require("multer");
const path = require("path");
const http = require("http");
const { Server } = require("socket.io");
const initDatabase = require("./init-db");
const moderationMiddleware = require("./middleware/moderationMiddleware");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*", // allow all origins for simplicity inside Docker network
    methods: ["GET", "POST"],
  },
});
const PORT = 5001;
const SECRET_Key = "i_am_hero";

app.use(cors());
app.use(bodyParser.json());

const db = mysql.createConnection({
  host: process.env.DB_HOST || "localhost",
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "semma@2004",
  database: process.env.DB_NAME || "socialapp",
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "./Post_images/");
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({ storage: storage });

app.use("/Post_images", express.static(path.join(__dirname, "Post_images")));

// Initialize database and tables on startup
(async () => {
  try {
    await initDatabase();
    console.log("Database initialization complete");
  } catch (err) {
    console.error("Database initialization failed:", err);
  }
})();

db.connect((err) => {
  if (err) throw err;
  console.log("MySQL Connected...");
});

app.post("/messages", (req, res) => {
  console.log(req.body);
  const { sender_id, receiver_id, message } = req.body;
  const sql =
    "INSERT INTO messages (sender_id, receiver_id, message) VALUES (?, ?, ?)";
  db.query(sql, [sender_id, receiver_id, message], (err) => {
    if (err) {
      console.error("Error saving message:", err);
      return res.status(500).json({ error: err.message });
    }
    res.send({ status: "Message saved" });
  });
});

app.get("/messages/:user1/:user2", (req, res) => {
  const { user1, user2 } = req.params;
  const sql = `
      SELECT * FROM messages
      WHERE (sender_id = ? AND receiver_id = ?)
         OR (sender_id = ? AND receiver_id = ?)
      ORDER BY timestamp ASC`;
  db.query(sql, [user1, user2, user2, user1], (err, results) => {
    if (err) {
      console.error("Error fetching messages:", err);
      return res.status(500).json({ error: err.message });
    }
    res.send(results);
  });
});

// ✅ Socket.IO logic
io.on("connection", (socket) => {
  console.log("New user connected:", socket.id);

  socket.on("join", (userId) => {
    console.log(`User ${userId} joined their room`);
    socket.join(userId.toString()); // join user to their room
  });

  socket.on("sendMessage", (data) => {
    const { sender_id, receiver_id, message } = data;
    console.log(`Message from ${sender_id} to ${receiver_id}: ${message}`);
    console.log(`Emitting to room: ${receiver_id.toString()}`);
    io.to(receiver_id.toString()).emit("receiveMessage", data);
  });

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
  });
});

app.post("/api/register", async (req, res) => {
  const { username, email, password, role } = req.body;
  const updated_date = new Date().toISOString().slice(0, 19).replace("T", " ");
  // if(userExists) return res.status(400).json({msg:'User already exists'});
  const [rows] = await db
    .promise()
    .query("select * from users where email=?", [email]);
  if (rows.length > 0) return res.status(400).json("user already exists");
  const hashedPassword = await bcrypt.hash(password, 10);
  console.log(hashedPassword);
  // users.push({username:username,password:hashedPassword,role:role});
  try {
    await db
      .promise()
      .query(
        "insert into users(username,email,password,role,updated_date) values(?,?,?,?,?)",
        [username, email, hashedPassword, role, updated_date]
      );
    res.json({ msg: "registered successfully" });
  } catch (err) {
    console.log(err);
    res.status(500).json({ msg: "server error" });
  }
});

app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;
  const [rows] = await db
    .promise()
    .query("select * from users where email=?", [email]);
  if (rows.length <= 0) return res.status(400).json({ msg: "user not exist" });
  const user = rows[0];
  console.log("User data from DB:", user);
  const match = await bcrypt.compare(password, user.password);
  if (!match) return res.status(400).json({ msg: "Invalid credentials" });
  const token = jwt.sign(
    {
      user_id: user.id,
      username: user.email,
      role: user.role,
    },
    SECRET_Key,
    { expiresIn: "1h" }
  );
  console.log("Generated token:", token);
  res.json({ token, msg: "Login successful" });
});

const verifyToken = (req, res, next) => {
  const token = req.headers["authorization"];
  if (!token) return res.status(403).json({ msg: "No token provided" });

  try {
    const decoded = jwt.verify(token, SECRET_Key);
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ msg: "Invalid token" });
  }
};

app.post(
  "/api/create-post",
  verifyToken,
  upload.single("image"),
  moderationMiddleware,  // ⭐ ADD AI MODERATION HERE
  async (req, res) => {
    const user_id = req.user.user_id;
    const { title, content } = req.body;
    const image = req.file ? req.file.filename : null;

    // Get moderation results from middleware
    const moderation = req.moderationResult;

    // Get moderation status (set by middleware)
    const moderation_status = req.body.moderation_status || 'approved';
    const is_hidden = req.body.is_hidden || false;

    // Extract sentiment and moderation data
    let sentiment = 'neutral';
    let sentiment_score = 0;
    let flagged_categories = '';
    let moderation_score = '';

    if (moderation) {
      sentiment = moderation.sentiment.sentiment;
      sentiment_score = moderation.sentiment.score;
      flagged_categories = JSON.stringify(moderation.moderation.flaggedCategories);
      moderation_score = JSON.stringify(moderation.moderation.scores);
    }

    try {
      await db
        .promise()
        .query(
          `INSERT INTO posts(
            user_id, title, content, image_url,
            moderation_status, sentiment, sentiment_score,
            flagged_categories, is_hidden, moderated_at, moderation_score
          ) VALUES(?,?,?,?,?,?,?,?,?,NOW(),?)`,
          [
            user_id, title, content, image,
            moderation_status, sentiment, sentiment_score,
            flagged_categories, is_hidden, moderation_score
          ]
        );

      // Send success response with moderation info
      res.json({
        success: true,
        msg: "post created successfully",
        moderation: {
          status: moderation_status,
          sentiment: sentiment,
          sentimentScore: sentiment_score,
          isHidden: is_hidden
        }
      });
    } catch (err) {
      console.error('Error creating post:', err);
      res.status(500).json({ success: false, msg: "server error" });
    }
  }
);

app.get("/api/feeds", verifyToken, async (req, res) => {
  try {
    const feeds = await db
      .promise()
      .query(
        `SELECT
          posts.id, posts.title, posts.content, posts.image_url, posts.created_at,
          posts.sentiment, posts.sentiment_score, posts.moderation_status,
          users.username,
          COUNT(likes.id) AS like_count
        FROM posts
        JOIN users ON posts.user_id = users.id
        LEFT JOIN likes ON likes.post_id = posts.id
        WHERE posts.is_hidden = FALSE
        GROUP BY posts.id, posts.title, posts.content, posts.created_at, users.username,
                 posts.sentiment, posts.sentiment_score, posts.moderation_status
        ORDER BY posts.created_at DESC`
      );
    res.json(feeds[0]);
  } catch (err) {
    res.status(500).json({ msg: "server error" });
  }
});

app.get("/api/search-posts", verifyToken, async (req, res) => {
  const { q } = req.query;
  try {
    const [result] = await db
      .promise()
      .query("select * from posts where title like ? or content like ?", [
        `%${q}%`,
        `%${q}%`,
      ]);
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: "server error" });
  }
});

app.get("/api/user-profile/:id", verifyToken, async (req, res) => {
  const user_id = req.params.id;
  try {
    const [user] = await db
      .promise()
      .query("select * from users where id=?", [user_id]);
    if (user.length == 0) {
      return res.status(404).json({ msg: "user not found" });
    }
    const user_posts = await db
      .promise()
      .query("select * from posts where user_id=?", [user_id]);
    res.json({ user_detail: user[0], user_posts: user_posts[0] });
  } catch (err) {
    res.status(500).json({ msg: "server error" });
  }
});

app.delete("/api/delete-post/:id", async (req, res) => {
  const id = req.params.id;
  try {
    await db.promise().query("delete from posts where id=?", [id]);
    res.json({ msg: "post deleted successfully" });
  } catch (err) {
    res.status(500).json({ msg: "server error" });
  }
});

app.get("/api/users", verifyToken, async (req, res) => {
  // const role = req.user.role;
  // if(role=='admin'){
  const [result] = await db
    .promise()
    .query("select * from users where role=?", ["user"]);
  return res.json(result);
  // }else{
  // res.json({msg:"access denied"});
  // }
});

app.get("/api/search-users/:search", verifyToken, async (req, res) => {
  const search = req.params.search;
  try {
    const [result] = await db
      .promise()
      .query("select * from users where username like ? or email like ?", [
        `%${search}%`,
        `%${search}%`,
      ]);
    res.json(result);
  } catch (err) {
    res.status(500).json({ msg: "server error" });
  }
});

app.delete("/api/delete-user/:id", async (req, res) => {
  const id = req.params.id;
  try {
    await db.promise().query("delete from users where id=?", [id]);
    res.json({ msg: "user deleted successfully" });
  } catch (err) {
    res.status(500).json({ msg: "server error" });
  }
});

app.post("/api/like/:id", verifyToken, async (req, res) => {
  const post_id = req.params.id;
  const user_id = req.user.user_id;
  try {
    const [result] = await db
      .promise()
      .query("select * from likes where user_id=? and post_id=?", [
        user_id,
        post_id,
      ]);
    if (result.length > 0) {
      await db
        .promise()
        .query("delete from likes where user_id=? and post_id=?", [
          user_id,
          post_id,
        ]);
    } else {
      await db
        .promise()
        .query("insert into likes(user_id,post_id) values(?,?)", [
          user_id,
          post_id,
        ]);
    }
  } catch (err) {
    res.json({ msg: "server error" });
  }
});

app.get("/api/feed/:id", verifyToken, async (req, res) => {
  const id = req.params.id;
  try {
    const [result] = await db
      .promise()
      .query(
        "SELECT posts.id,posts.user_id,posts.title,posts.content,posts.created_at,posts.image_url,users.username,COUNT(likes.id) AS like_count FROM posts JOIN users ON posts.user_id = users.id LEFT JOIN likes ON likes.post_id = posts.id where posts.id=? GROUP BY posts.id, posts.title, posts.content, posts.created_at, users.username",
        [id]
      );
    res.json(result[0]);
  } catch (err) {
    res.json({ msg: "server error" });
  }
});

app.post("/api/post-comment/:id", verifyToken, moderationMiddleware, async (req, res) => {
  const post_id = req.params.id;
  const user_id = req.user.user_id;
  const { content } = req.body;

  // Get moderation results from middleware
  const moderation = req.moderationResult;

  // Get moderation status (set by middleware)
  const moderation_status = req.body.moderation_status || 'approved';
  const is_hidden = req.body.is_hidden || false;

  // Extract sentiment and moderation data
  let sentiment = 'neutral';
  let sentiment_score = 0;
  let flagged_categories = '';

  if (moderation) {
    sentiment = moderation.sentiment.sentiment;
    sentiment_score = moderation.sentiment.score;
    flagged_categories = JSON.stringify(moderation.moderation.flaggedCategories);
  }

  try {
    await db
      .promise()
      .query(
        `INSERT INTO comments(
          user_id, post_id, content,
          moderation_status, sentiment, sentiment_score,
          flagged_categories, is_hidden, moderated_at
        ) VALUES(?,?,?,?,?,?,?,?,NOW())`,
        [
          user_id, post_id, content,
          moderation_status, sentiment, sentiment_score,
          flagged_categories, is_hidden
        ]
      );

    res.json({
      success: true,
      msg: "comment posted successfully",
      moderation: {
        status: moderation_status,
        sentiment: sentiment,
        isHidden: is_hidden
      }
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({ success: false, msg: "server error" });
  }
});

app.get("/api/comments/:id", verifyToken, async (req, res) => {
  const post_id = req.params.id;
  try {
    const results = await db
      .promise()
      .query(
        "select comments.*,users.username from comments join users on comments.user_id = users.id where post_id=?",
        [post_id]
      );
    res.json(results[0]);
    // console.log(results[0])
  } catch (err) {
    res.status(500).json({ msg: "server error" });
  }
});

app.post(
  "/api/initiate-connection/:id/:user_id",
  verifyToken,
  async (req, res) => {
    const receiver_id = req.params.id;
    const requester_id = req.params.user_id;
    console.log(receiver_id);
    console.log(requester_id);
    try {
      await db
        .promise()
        .query(
          "insert into connections(requester_id,receiver_id,status) values(?,?,?)",
          [requester_id, receiver_id, "Pending"]
        );
      res.json("Connection initiated");
    } catch (err) {
      console.log(err);
      res.json("server error");
    }
  }
);

app.get("/api/connections/:user_id", verifyToken, async (req, res) => {
  const user_id = req.params.user_id;
  try {
    const [friends] = await db
      .promise()
      .query(
        "select u.id as friend_id,u.username from connections c join users u on u.id = case when requester_id=? then receiver_id else requester_id end where c.status='accepted' and (? in (requester_id,receiver_id))",
        [user_id, user_id]
      );
    res.json(friends);
    //   console.log(friends)
  } catch (err) {
    res.json("retrival error");
    console.log(err);
  }
});

app.get("/api/friend-requests/:user_id", verifyToken, async (req, res) => {
  const user_id = req.params.user_id;
  try {
    const [requests] = await db
      .promise()
      .query(
        "select c.id as connection_id,u.id,u.username from connections c join users u on c.requester_id = u.id where c.receiver_id =? and c.status='Pending'",
        [user_id]
      );
    res.json(requests);
  } catch (err) {
    console.log(err);
  }
});

app.put("/api/handle-request/:id", async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  if (!["accepted", "rejected"].includes(status)) {
    return res.status(400).json({ error: "Invalid staus" });
  }
  console.log(id + " " + status);
  try {
    await db
      .promise()
      .query("UPDATE connections SET status = ? WHERE id = ?", [status, id]);
    res.json({ success: true, message: `Friend request ${status}` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to request" });
  }
});

// ==============================================================
// ADMIN MODERATION ENDPOINTS
// ==============================================================

// Get all flagged content for admin review
app.get("/api/admin/moderation/flagged", verifyToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin') {
      return res.status(403).json({ msg: "Access denied. Admin only." });
    }

    // Get all flagged posts and comments
    const [flaggedPosts] = await db.promise().query(`
      SELECT
        'post' as content_type,
        p.id as content_id,
        p.user_id,
        u.username,
        p.title,
        p.content as content_preview,
        CONCAT(p.title, ' ', p.content) as full_content,
        p.moderation_status,
        p.sentiment,
        p.sentiment_score,
        p.flagged_categories,
        p.moderation_score,
        p.created_at
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.moderation_status = 'flagged'
      ORDER BY p.created_at DESC
      LIMIT 50
    `);

    const [flaggedComments] = await db.promise().query(`
      SELECT
        'comment' as content_type,
        c.id as content_id,
        c.user_id,
        u.username,
        c.content as content_preview,
        c.content as full_content,
        c.moderation_status,
        c.sentiment,
        c.sentiment_score,
        c.flagged_categories,
        c.created_at
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.moderation_status = 'flagged'
      ORDER BY c.created_at DESC
      LIMIT 50
    `);

    // Combine both arrays
    const allFlagged = [...flaggedPosts, ...flaggedComments];

    // Sort by date
    allFlagged.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    res.json({ items: allFlagged });

  } catch (err) {
    console.error('Error fetching flagged content:', err);
    res.status(500).json({ msg: "server error" });
  }
});

// Get moderation statistics for admin dashboard
app.get("/api/admin/moderation/stats", verifyToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin') {
      return res.status(403).json({ msg: "Access denied. Admin only." });
    }

    // Get total flagged posts
    const [flaggedPosts] = await db.promise().query(
      "SELECT COUNT(*) as count FROM posts WHERE moderation_status = 'flagged'"
    );

    // Get total flagged comments
    const [flaggedComments] = await db.promise().query(
      "SELECT COUNT(*) as count FROM comments WHERE moderation_status = 'flagged'"
    );

    // Get auto-hidden posts
    const [hiddenPosts] = await db.promise().query(
      "SELECT COUNT(*) as count FROM posts WHERE is_hidden = TRUE"
    );

    // Get average sentiment
    const [avgSentiment] = await db.promise().query(
      "SELECT AVG(sentiment_score) as avg FROM posts WHERE sentiment_score IS NOT NULL"
    );

    // Convert avg to number and handle null/undefined
    const avgScore = avgSentiment[0].avg ? Number(avgSentiment[0].avg) : 0;

    res.json({
      totalFlagged: flaggedPosts[0].count + flaggedComments[0].count,
      pending: flaggedPosts[0].count + flaggedComments[0].count,
      autoHidden: hiddenPosts[0].count,
      avgSentiment: avgScore.toFixed(2)
    });

  } catch (err) {
    console.error('Error fetching moderation stats:', err);
    res.status(500).json({ msg: "server error" });
  }
});

// Approve flagged content (admin action)
app.post("/api/admin/moderation/approve", verifyToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin') {
      return res.status(403).json({ msg: "Access denied. Admin only." });
    }

    const { contentId, contentType } = req.body;

    if (contentType === 'post') {
      await db.promise().query(
        "UPDATE posts SET moderation_status = 'approved', is_hidden = FALSE WHERE id = ?",
        [contentId]
      );
    } else if (contentType === 'comment') {
      await db.promise().query(
        "UPDATE comments SET moderation_status = 'approved', is_hidden = FALSE WHERE id = ?",
        [contentId]
      );
    }

    res.json({ success: true, msg: "Content approved" });

  } catch (err) {
    console.error('Error approving content:', err);
    res.status(500).json({ msg: "server error" });
  }
});

// ==============================================================
// END OF ADMIN MODERATION ENDPOINTS
// ==============================================================

server.listen(PORT, '0.0.0.0', () =>
  console.log(`Backend running with Socket.IO on http://0.0.0.0:${PORT}`)
);

