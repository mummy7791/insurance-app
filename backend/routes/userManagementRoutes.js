const bcrypt = require("bcryptjs");
const express = require("express");
const router = express.Router();

const User = require("../models/User");
const auth = require("../middleware/auth");
const createAuditLog = require("../utils/createAuditLog");
const PendingAdvisor = require("../models/PendingAdvisor");
const { sendSmsOTP, normalizeIndianMobile } = require("../services/smsService");
const crypto = require("crypto");

const allowedRoles = [
  "admin",
  "bm",
  "unit_manager",
  "agency_manager",
  "agent",
  "advisor",
];

const allowedStatus = ["active", "blocked"];


router.post("/advisor/request-otp", auth(["admin"]), async (req,res)=>{try{
 const {name,email,phone,advisorCode,address,password,status}=req.body; const cleanEmail=String(email||"").toLowerCase().trim(); const cleanPhone=normalizeIndianMobile(phone);
 if(!name||!cleanEmail||!cleanPhone||!advisorCode||!password) return res.status(400).json({message:"Name, email, phone, advisor code and password are required"});
 if(!/^[6-9]\d{9}$/.test(cleanPhone)) return res.status(400).json({message:"Enter a valid 10-digit Indian mobile number"});
 if(String(password).length<8) return res.status(400).json({message:"Password must be at least 8 characters"});
 if(await User.findOne({email:cleanEmail})) return res.status(409).json({message:"User already exists with this email"});
 const otp=crypto.randomInt(100000,1000000).toString(); const hashedPassword=await bcrypt.hash(String(password),10);
 await PendingAdvisor.deleteMany({$or:[{email:cleanEmail},{phone:cleanPhone}]});
 const pending=await PendingAdvisor.create({name:String(name).trim(),email:cleanEmail,phone:cleanPhone,advisorCode,address:address||"",password:hashedPassword,status:status||"active",otp,otpExpires:new Date(Date.now()+10*60*1000),expiresAt:new Date(Date.now()+30*60*1000)});
 await sendSmsOTP(cleanPhone,otp);
 res.json({message:"OTP sent to advisor mobile number",verificationId:pending._id,phone:cleanPhone});
 }catch(error){console.error("Advisor OTP send error:",error);res.status(500).json({message:"Could not send advisor OTP"});}});
router.post("/advisor/verify-firebase-phone", auth(["admin"]), async(req,res)=>{try{
 const {name,email,phone,advisorCode,address,password,status,idToken}=req.body;
 const cleanEmail=String(email||"").toLowerCase().trim(); const cleanPhone=normalizeIndianMobile(phone);
 if(!name||!cleanEmail||!cleanPhone||!advisorCode||!password||!idToken) return res.status(400).json({message:"Advisor details and verified mobile token are required"});
 if(!/^[6-9]\d{9}$/.test(cleanPhone)) return res.status(400).json({message:"Enter a valid 10-digit Indian mobile number"});
 if(String(password).length<8) return res.status(400).json({message:"Password must be at least 8 characters"});
 if(await User.findOne({email:cleanEmail})) return res.status(409).json({message:"User already exists with this email"});
 const firebaseApiKey=process.env.FIREBASE_WEB_API_KEY||"AIzaSyAVdZx21Nf_BSizmRZEwThZppjez8ACvRU";
 const response=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken})});
 const firebaseData=await response.json().catch(()=>({})); const firebaseUser=firebaseData?.users?.[0]; const verifiedPhone=normalizeIndianMobile(firebaseUser?.phoneNumber||"");
 if(!response.ok||!firebaseUser||verifiedPhone!==cleanPhone) return res.status(401).json({message:"Firebase mobile verification failed"});
 const hashedPassword=await bcrypt.hash(String(password),10);
 await PendingAdvisor.deleteMany({$or:[{email:cleanEmail},{phone:cleanPhone}]});
 const pending=await PendingAdvisor.create({name:String(name).trim(),email:cleanEmail,phone:cleanPhone,advisorCode,address:address||"",password:hashedPassword,status:status||"active",otp:"VERIFIED",otpExpires:new Date(Date.now()+30*60*1000),verifiedAt:new Date(),expiresAt:new Date(Date.now()+30*60*1000)});
 res.json({message:"Mobile number verified. You can create the advisor now.",verificationId:pending._id});
 }catch(error){console.error("Advisor Firebase phone verification error:",error);res.status(500).json({message:"Advisor mobile verification failed"});}});

router.post("/advisor/verify-otp", auth(["admin"]), async(req,res)=>{try{
 const {verificationId,otp}=req.body; const pending=await PendingAdvisor.findById(verificationId);
 if(!pending||pending.expiresAt<new Date()) return res.status(400).json({message:"Verification session expired"});
 if(pending.otpExpires<new Date()) return res.status(400).json({message:"OTP expired. Send a new OTP"});
 if(!/^\d{6}$/.test(String(otp||"").trim()) || pending.otp!==String(otp||"").trim()){pending.otpAttempts=(pending.otpAttempts||0)+1;await pending.save();if(pending.otpAttempts>=5){await PendingAdvisor.findByIdAndDelete(pending._id);return res.status(429).json({message:"Too many invalid attempts. Send OTP again"});}return res.status(400).json({message:"Invalid OTP"});}
 pending.verifiedAt=new Date(); pending.otp="VERIFIED"; await pending.save(); res.json({message:"Mobile number verified. You can create the advisor now.",verificationId:pending._id});
 }catch(error){console.error("Advisor OTP verify error:",error);res.status(500).json({message:"OTP verification failed"});}});

router.post("/advisor/direct", auth(["admin"]), async (req, res) => {
  try {
    const { name, email, phone, advisorCode, address, password, status = "active", profilePhoto = "" } = req.body || {};
    if (!allowedStatus.includes(status) || typeof profilePhoto !== "string" || (profilePhoto && (profilePhoto.length > 200000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(profilePhoto)))) return res.status(400).json({ message: "Invalid status or photo" });
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const cleanPhone = normalizeIndianMobile(phone);
    if (typeof name !== "string" || !name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || !/^[6-9]\d{9}$/.test(cleanPhone) || typeof advisorCode !== "string" || !advisorCode.trim()) {
      return res.status(400).json({ message: "Valid name, email, phone and advisor code required" });
    }
    if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password, "utf8") > 72 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return res.status(400).json({ message: "Invalid password" });
    }
    if (await User.exists({ $or: [{ email: cleanEmail }, { phone: cleanPhone }, { advisorCode: advisorCode.trim() }] })) {
      return res.status(409).json({ message: "Email, phone or advisor code already in use" });
    }
    const user = await User.create({
      name: name.trim(), email: cleanEmail, phone: cleanPhone,
      advisorCode: advisorCode.trim(), address: typeof address === "string" ? address.trim() : "",
      password: await bcrypt.hash(password, 10), role: "advisor", status, profilePhoto,
      advisorLoginMethod: "password", isEmailVerified: false,
      permissions: ["plans", "commission", "profile"],
    });
    await createAuditLog({ req, action: "CREATE", module: "USER_MANAGEMENT",
      description: "Created password-only advisor account; phone unverified", targetUserId: user._id });
    return res.status(201).json({ _id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role, status: user.status, profilePhoto: user.profilePhoto, advisorCode: user.advisorCode, address: user.address, createdAt: user.createdAt, advisorLoginMethod: user.advisorLoginMethod });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ message: "Account already exists" });
    console.error("Direct advisor creation failed:", error);
    return res.status(500).json({ message: "Advisor creation failed" });
  }
});

router.post("/", auth(["admin"]), async (req, res) => {
  try {
    const { name, email, role, status, phone, advisorCode, address, password, verificationId, profilePhoto } = req.body;
    if (profilePhoto && (typeof profilePhoto !== "string" || profilePhoto.length > 200000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(profilePhoto))) {
      return res.status(400).json({ message: "Invalid advisor photo. Use JPG, PNG or WebP under 150 KB." });
    }

    if (!name || !email || !role || (role === "advisor" && (!phone || !advisorCode || !password))) {
      return res.status(400).json({
        message: role === "advisor" ? "Name, email, phone, advisor code and password are required" : "Name, email and role are required",
      });
    }

    if (!allowedRoles.includes(role)) {
      return res.status(400).json({ message: "Invalid role" });
    }

    if (status && !allowedStatus.includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }

    const cleanEmail = email.toLowerCase().trim();

    const existingUser = await User.findOne({ email: cleanEmail });

    if (existingUser) {
      return res.status(400).json({
        message: "User already exists with this email",
      });
    }

    if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password, "utf8") > 72 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return res.status(400).json({ message: "Password must contain a letter and number, be at least 8 characters and at most 72 bytes" });
    }
    let hashedPassword = await bcrypt.hash(password, 10);

    if (role === "advisor") {
      const pending = verificationId ? await PendingAdvisor.findById(verificationId) : null;
      if (!pending || !pending.verifiedAt || pending.expiresAt <= new Date() || pending.email !== cleanEmail || pending.phone !== normalizeIndianMobile(phone)) return res.status(403).json({ message: "Verify advisor mobile number OTP before creating account" });
      hashedPassword = pending.password;
    }

    const user = await User.create({
      name: name.trim(),
      email: cleanEmail,
      phone: phone || "",
      advisorCode: advisorCode || "",
      profilePhoto: role === "advisor" ? (profilePhoto || "") : "",
      address: address || "",
      password: hashedPassword,
      role,
      status: status || "active",
      isEmailVerified: role === "advisor",
      permissions: role === "advisor" ? ["plans", "commission", "profile"] : [],
    });

    if (role === "advisor" && verificationId) await PendingAdvisor.findByIdAndDelete(verificationId);

    await createAuditLog({
      req,
      action: "CREATE",
      module: "USER_MANAGEMENT",
      description: `Created user ${user.name} (${user.email}) with role ${user.role}`,
      targetUserId: user._id,
    });

    res.status(201).json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      phone: user.phone,
      advisorCode: user.advisorCode,
      profilePhoto: user.profilePhoto,
      address: user.address,
      createdAt: user.createdAt,
    });
  } catch (error) {
    console.error("User create error:", error);
    res.status(500).json({ message: "User create failed" });
  }
});

router.get("/", auth(["admin"]), async (req, res) => {
  try {
    const users = await User.find()
      .select("-password -refreshToken -otp -otpExpires -otpAttempts -otpLockedUntil")
      .sort({ createdAt: -1 });

    res.json(users);
  } catch (error) {
    console.error("Users fetch error:", error);
    res.status(500).json({ message: "Users fetch failed" });
  }
});

router.put("/:id/role", auth(["admin"]), async (req, res) => {
  try {
    const { role } = req.body;

    if (!allowedRoles.includes(role)) {
      return res.status(400).json({ message: "Invalid role" });
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { role },
      { new: true }
    ).select("-password -refreshToken -otp -otpExpires -otpAttempts -otpLockedUntil");

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    await createAuditLog({
      req,
      action: "ROLE_UPDATE",
      module: "USER_MANAGEMENT",
      description: `Updated user ${user.email} role to ${user.role}`,
      targetUserId: user._id,
    });

    res.json(user);
  } catch (error) {
    console.error("Role update error:", error);
    res.status(500).json({ message: "Role update failed" });
  }
});

router.put("/:id/profile-photo", auth(["admin"]), async (req, res) => {
  try {
    const { profilePhoto } = req.body;
    if (typeof profilePhoto !== "string" || (profilePhoto && (profilePhoto.length > 200000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(profilePhoto)))) {
      return res.status(400).json({ message: "Invalid photo. Use JPG, PNG or WebP under 150 KB." });
    }
    const user = await User.findOneAndUpdate({ _id: req.params.id, role: "advisor" }, { profilePhoto }, { new: true }).select("-password -refreshToken -otp -otpExpires -otpAttempts -otpLockedUntil");
    if (!user) return res.status(404).json({ message: "Advisor not found" });
    await createAuditLog({ req, action: "UPDATE", module: "USER_MANAGEMENT", description: `Updated profile photo for advisor ${user.email}`, targetUserId: user._id });
    res.json(user);
  } catch (error) {
    console.error("Advisor photo update error:", error);
    res.status(500).json({ message: "Advisor photo update failed" });
  }
});

router.put("/:id/status", auth(["admin"]), async (req, res) => {
  try {
    const { status } = req.body;

    if (!allowedStatus.includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    ).select("-password -refreshToken -otp -otpExpires -otpAttempts -otpLockedUntil");

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    await createAuditLog({
      req,
      action: "STATUS_UPDATE",
      module: "USER_MANAGEMENT",
      description: `Updated user ${user.email} status to ${user.status}`,
      targetUserId: user._id,
    });

    res.json(user);
  } catch (error) {
    console.error("User status update error:", error);
    res.status(500).json({ message: "User status update failed" });
  }
});

router.delete("/:id", auth(["admin"]), async (req, res) => {
  try {
    const user = await User.findByIdAndDelete(req.params.id);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    await createAuditLog({
      req,
      action: "DELETE",
      module: "USER_MANAGEMENT",
      description: `Deleted user ${user.name} (${user.email})`,
      targetUserId: user._id,
    });

    res.json({ message: "User deleted" });
  } catch (error) {
    console.error("User delete error:", error);
    res.status(500).json({ message: "User delete failed" });
  }
});

module.exports = router;