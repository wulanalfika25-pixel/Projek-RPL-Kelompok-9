const express = require("express");
const mysql = require("mysql");
const cors = require("cors");
const path = require("path"); // Library bawaan Node.js untuk mengatur lokasi file
const app = express();

app.use(cors());
app.use(express.json());

// --- KONFIGURASI AGAR BISA DIAKSES LEWAT BROWSER ---
// Baris ini membuat file index.html dan folder Anda bisa diakses langsung via localhost:3000
app.use(express.static(path.join(__dirname, "/")));

const db = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "",
    database: "mini_elibrary"
});

db.connect(err => {
    if (err) {
        console.error("Gagal konek DB! Pastikan XAMPP (MySQL) sudah aktif:", err);
    } else {
        console.log("Database Terhubung!");
    }
});

// ROUTE UTAMA: Saat buka localhost:3000, langsung munculkan tampilan admin
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

// --- AUTH ---
app.post("/login", (req, res) => {
    const { username, password } = req.body;
    const sql = "SELECT * FROM admin WHERE username = ? AND password = ?";
    db.query(sql, [username, password], (err, result) => {
        if (err) return res.status(500).json({ success: false, message: "Error Database" });
        if (result && result.length > 0) res.json({ success: true });
        else res.status(401).json({ success: false, message: "Username/Password Salah" });
    });
});

// --- CRUD BUKU ---
app.get("/buku", (req, res) => {
    db.query("SELECT * FROM buku", (err, result) => {
        if (err) return res.status(500).json(err);
        res.json(result);
    });
});

app.post("/buku", (req, res) => {
    const { judul, stok } = req.body;
    // Nilai default: Penulis 'Admin', Tahun 2026 (Bisa disesuaikan)
    db.query("INSERT INTO buku (judul, penulis, tahun, stok) VALUES (?, 'Admin', 2026, ?)", [judul, stok], (err) => {
        if (err) return res.status(500).json(err);
        res.json({ message: "Berhasil simpan" });
    });
});

app.put("/buku/:id", (req, res) => {
    const { judul, stok } = req.body;
    db.query("UPDATE buku SET judul = ?, stok = ? WHERE id_buku = ?", [judul, stok, req.params.id], (err) => {
        if (err) return res.status(500).json({ message: "Gagal update" });
        res.json({ message: "Berhasil update" });
    });
});

app.delete("/buku/:id", (req, res) => {
    // Menghapus data buku (Akan gagal jika ID buku masih tercatat di tabel peminjaman)
    db.query("DELETE FROM buku WHERE id_buku = ?", [req.params.id], (err) => {
        if (err) return res.status(500).json({ message: "Gagal hapus. Buku mungkin masih dalam status pinjam." });
        res.json({ message: "Berhasil hapus" });
    });
});

// --- TRANSAKSI & LAPORAN ---
app.get("/peminjaman-aktif", (req, res) => {
    // JOIN untuk mengambil Nama Buku dari ID Buku yang dipinjam
    const sql = `
        SELECT p.*, b.judul 
        FROM peminjaman p 
        JOIN buku b ON p.id_buku = b.id_buku 
        WHERE p.tanggal_kembali IS NULL`;
    db.query(sql, (err, result) => {
        if (err) return res.status(500).json(err);
        res.json(result);
    });
});

app.post("/pinjam", (req, res) => {
    const { id_buku, nama_peminjam, tanggal_pinjam } = req.body;
    
    // 1. Simpan data ke tabel peminjaman
    db.query("INSERT INTO peminjaman (id_buku, nama_peminjam, tanggal_pinjam) VALUES (?, ?, ?)", [id_buku, nama_peminjam, tanggal_pinjam], (err) => {
        if (err) return res.status(500).json(err);
        
        // 2. Kurangi stok buku secara otomatis
        db.query("UPDATE buku SET stok = stok - 1 WHERE id_buku = ?", [id_buku]);
        res.json({ success: true });
    });
});

app.post("/kembali/:id", (req, res) => {
    const id_pinjam = req.params.id;
    const { tanggal_kembali } = req.body;

    // 1. Ambil data pinjam untuk menghitung denda
    db.query("SELECT * FROM peminjaman WHERE id_pinjam = ?", [id_pinjam], (err, result) => {
        if (err || result.length === 0) return res.status(500).json({ message: "Data tidak ditemukan" });

        const data = result[0];
        const tglPinjam = new Date(data.tanggal_pinjam);
        const tglKembali = new Date(tanggal_kembali);
        
        // Logika Hitung Hari (Diberi batas 7 hari)
        const diffTime = Math.abs(tglKembali - tglPinjam);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        
        let denda = 0;
        if (diffDays > 7) {
            denda = (diffDays - 7) * 2000; // Denda Rp 2.000 per hari keterlambatan
        }

        // 2. Update status kembali, denda, dan kembalikan stok buku
        db.query("UPDATE peminjaman SET tanggal_kembali = ?, denda = ? WHERE id_pinjam = ?", [tanggal_kembali, denda, id_pinjam], (err) => {
            if (err) return res.status(500).json(err);
            
            // Tambahkan kembali stok buku yang sudah dipulangkan
            db.query("UPDATE buku SET stok = stok + 1 WHERE id_buku = ?", [data.id_buku]);
            res.json({ success: true, denda: denda });
        });
    });
});

// Menjalankan server
const PORT = 3000;
app.listen(PORT, () => {
    console.log(`-------------------------------------------`);
    console.log(`Server Berhasil Dijalankan!`);
    console.log(`Akses Aplikasi di: http://localhost:${PORT}`);
    console.log(`-------------------------------------------`);
});