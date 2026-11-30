import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../services/api";
import MainLayout from "../layouts/MainLayout";

type UserRole = "advisor";
type UserStatus = "active" | "blocked";
type BankSubmission={_id:string;advisorName:string;advisorCode?:string;accountHolderName:string;bankName:string;accountNumber:string;ifscCode:string;branchName?:string;documentType:string;fileName:string;status:"Submitted"|"Approved"|"Rejected";adminRemarks?:string;submittedAt?:string};

type UserItem = {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  status?: UserStatus;
  phone?: string;
  advisorCode?: string;
  address?: string;
  profilePhoto?: string;
  createdAt?: string;
};

type UserForm = {
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  phone: string;
  advisorCode: string;
  address: string;
  password: string;
  profilePhoto: string;
};

const initialForm: UserForm = {
  name: "",
  email: "",
  role: "advisor",
  status: "active",
  phone: "",
  advisorCode: "",
  address: "",
  password: "",
  profilePhoto: "",
};

export default function UserManagement() {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [photoUpdatingId, setPhotoUpdatingId] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<UserForm>(initialForm);
  const [bankSubmissions,setBankSubmissions]=useState<BankSubmission[]>([]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<UserItem[]>("/user-management");
      if (!Array.isArray(res.data)) throw new Error("Invalid advisor list response");
      setUsers(res.data);
    } catch (error) {
      console.error("Users load error:", error);
      alert("Advisor list could not be loaded. Please retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBankSubmissions=useCallback(async()=>{try{const r=await api.get<BankSubmission[]>("/advisor-bank/admin");if(!Array.isArray(r.data))throw new Error("Invalid bank submissions response");setBankSubmissions(r.data)}catch(e){console.error("Bank submissions load error",e)}},[]);
  const reviewBank=async(item:BankSubmission,status:"Approved"|"Rejected")=>{const remarks=status==="Rejected"?window.prompt("Enter rejection reason"):window.prompt("Approval remarks (optional)","Bank account verified");if(status==="Rejected"&&!remarks)return;try{const r=await api.patch<BankSubmission>(`/advisor-bank/${item._id}/review`,{status,remarks:remarks||""});setBankSubmissions(p=>p.map(x=>x._id===item._id?r.data:x))}catch{alert("Bank review failed")}};
  const downloadBankPdf=async(item:BankSubmission)=>{try{const r=await api.get(`/advisor-bank/${item._id}/pdf`,{responseType:"blob"});const url=URL.createObjectURL(new Blob([r.data],{type:"application/pdf"}));const a=document.createElement("a");a.href=url;a.download=`advisor-bank-${item.advisorCode||item._id}.pdf`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch{alert("Unable to download bank details PDF")}};
  const viewBankProof=async(item:BankSubmission)=>{try{const r=await api.get(`/advisor-bank/${item._id}/file`,{responseType:"blob"});const url=URL.createObjectURL(r.data);window.open(url,"_blank","noopener,noreferrer");setTimeout(()=>URL.revokeObjectURL(url),60000)}catch{alert("Unable to open bank proof")}};

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadUsers(); void loadBankSubmissions();
    }, 0);

    return () => clearTimeout(timer);
  }, [loadUsers,loadBankSubmissions]);


  const handlePhoto = (file?: File) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 140000) {
      alert("Choose a JPG, PNG or WebP photo smaller than 140 KB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setForm(prev => ({ ...prev, profilePhoto: String(reader.result || "") }));
    reader.readAsDataURL(file);
  };

  const createUser = async () => {
    if (creating) return;
    if (!form.name || !form.email || !form.phone || !form.advisorCode || !form.password) {
      alert("Name, Email, Phone, Advisor Code and Password required");
      return;
    }

    try {
      setCreating(true);

      const res = await api.post<UserItem>("/user-management/advisor/direct", {
        name: form.name,
        email: form.email,
        role: form.role,
        status: form.status,
        phone: form.phone,
        advisorCode: form.advisorCode,
        address: form.address,
        password: form.password,
        profilePhoto: form.profilePhoto,
      });

      if (!res.data?._id) throw new Error("Invalid advisor creation response");
      setUsers((prev) => [res.data, ...prev]);
      setForm(initialForm);
      alert("User created successfully");
    } catch (error) {
      console.error("User create error:", error);
      alert((error as {response?: {data?: {message?: string}}})?.response?.data?.message || "Advisor creation failed");
    } finally {
      setCreating(false);
    }
  };

  const removeAdvisorPhoto = async (user: UserItem) => {
    if (!user.profilePhoto || !window.confirm(`Remove profile photo for ${user.name}?`)) return;
    try {
      const res = await api.put<UserItem>(`/user-management/${user._id}/profile-photo`, { profilePhoto: "" });
      setUsers(prev => prev.map(item => item._id === user._id ? res.data : item));
    } catch (error) {
      console.error("Advisor photo removal error:", error);
      alert("Could not remove advisor photo");
    }
  };

  const updateAdvisorPhoto = async (user: UserItem, file?: File) => {
    if (!file || photoUpdatingId) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 140000) {
      alert("Choose a JPG, PNG or WebP photo smaller than 140 KB");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        setPhotoUpdatingId(user._id);
        const res = await api.put<UserItem>(`/user-management/${user._id}/profile-photo`, { profilePhoto: String(reader.result || "") });
        setUsers(prev => prev.map(item => item._id === user._id ? res.data : item));
        alert("Advisor photo updated successfully");
      } catch (error) {
        console.error("Advisor photo update error:", error);
        alert("Could not update advisor photo");
      } finally {
        setPhotoUpdatingId("");
      }
    };
    reader.readAsDataURL(file);
  };

  const updateStatus = async (id: string, status: UserStatus) => {
    try {
      const res = await api.put<UserItem>(`/user-management/${id}/status`, {
        status,
      });

      setUsers((prev) =>
        prev.map((user) => (user._id === id ? res.data : user))
      );
    } catch (error) {
      console.error("Status update error:", error);
      alert("Status update failed");
    }
  };

  const deleteUser = async (id: string) => {
    const ok = window.confirm("Delete this user?");
    if (!ok) return;

    try {
      await api.delete(`/user-management/${id}`);
      setUsers((prev) => prev.filter((user) => user._id !== id));
    } catch (error) {
      console.error("User delete error:", error);
      alert("User delete failed");
    }
  };

  const filteredUsers = useMemo(() => {
    return users.filter((user) => {
      if (user.role !== "advisor") return false;
      const text = `${user.name} ${user.email} ${user.role}`.toLowerCase();
      return text.includes(search.toLowerCase());
    });
  }, [users, search]);

  return (
    <MainLayout
      title="Advisor Access"
      subtitle="Admin creates advisor login access, profile and account status"
    >
      <div className="admin-page-summary"><div><span className="eyebrow">ACCESS CONTROL</span><h2>Staff access workspace</h2><p>Create advisor accounts with email/password login and a contact-only mobile number (not verified).</p></div><div className="admin-summary-metrics"><div><span>Total Advisors</span><strong>{users.filter((u) => u.role === "advisor").length}</strong></div><div><span>Active</span><strong>{users.filter((u) => u.role === "advisor" && u.status !== "blocked").length}</strong></div><div><span>Blocked</span><strong>{users.filter((u) => u.status === "blocked").length}</strong></div></div></div>

      <div className="cards admin-kpi-grid">
        <div className="card">
          <h3>Total Advisors</h3>
          <h1>{users.filter((u) => u.role === "advisor").length}</h1>
        </div>

        <div className="card">
          <h3>Active</h3>
          <h1>{users.filter((u) => u.role === "advisor" && u.status !== "blocked").length}</h1>
        </div>

        <div className="card">
          <h3>Advisor Access</h3>
          <h1>Plans + Commission</h1>
        </div>

        <div className="card">
          <h3>Blocked</h3>
          <h1>{users.filter((u) => u.status === "blocked").length}</h1>
        </div>
      </div>

      <div className="section">
        <span className="eyebrow">NEW ADVISOR ACCOUNT</span><h2>Create advisor login</h2><p className="section-copy">Advisor can access only Plans, Commission and their Profile.</p>

        <div style={{display:"flex",gap:16,alignItems:"center",flexWrap:"wrap",margin:"18px 0"}}>
          {form.profilePhoto ? <img src={form.profilePhoto} alt="Advisor preview" style={{width:88,height:88,borderRadius:"50%",objectFit:"cover"}} /> : <div style={{width:88,height:88,borderRadius:"50%",background:"#e8f5ec",display:"grid",placeItems:"center",fontWeight:700,color:"#087747"}}>Photo</div>}
          <label>Advisor Profile Photo (JPG/PNG/WebP, max 140 KB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>handlePhoto(e.target.files?.[0])} /></label>
          {form.profilePhoto && <button type="button" className="mini-btn" onClick={()=>setForm(prev=>({...prev,profilePhoto:""}))}>Remove photo</button>}
        </div>
        <div className="form-grid">
          <input
            placeholder="Full Name"
            value={form.name}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, name: e.target.value }))
            }
          />

          <input
            type="email"
            placeholder="Email Address"
            value={form.email}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, email: e.target.value }))
            }
          />

          <input value="Advisor" disabled />

          <input placeholder="Contact Mobile (not verified)" value={form.phone} onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))} />
          <input placeholder="Advisor Code" value={form.advisorCode} onChange={(e) => setForm((prev) => ({ ...prev, advisorCode: e.target.value }))} />
          <input placeholder="Address" value={form.address} onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))} />
          <input type="password" placeholder="Temporary Password (min 8 characters)" value={form.password} onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))} />

          <select
            value={form.status}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                status: e.target.value as UserStatus,
              }))
            }
          >
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
          </select>
        </div>

        <p className="section-copy">Mobile is for contact only. Share the password securely with the advisor.</p>
        <button
          className="btn small-btn"
          onClick={createUser}
          disabled={creating}
          style={{ marginTop: 14 }}
        >
          {creating ? "Creating..." : "Create Advisor"}
        </button>
      </div>

      <div className="section">
        <div className="section-heading-row"><div><span className="eyebrow">STAFF DIRECTORY</span><h2>Search users</h2></div><button className="mini-btn" onClick={loadUsers}>Refresh</button></div>

        <div className="admin-search-bar">
          <input
            placeholder="Search name, email, role"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <span>{filteredUsers.length} records</span>
        </div>
      </div>

      <div className="section admin-table-section">
        <div className="section-heading-row"><div><span className="eyebrow">PAYOUT VERIFICATION</span><h2>Advisor bank account submissions</h2></div><button className="mini-btn" onClick={loadBankSubmissions}>Refresh</button></div>
        <p className="section-copy">Review the payout account and uploaded passbook, cancelled cheque or bank statement before approving advisor settlements.</p>
        {bankSubmissions.length===0?<p>No bank submissions found.</p>:<div className="premium-table-wrap"><table className="table"><thead><tr><th>Advisor</th><th>Bank Account</th><th>IFSC / Branch</th><th>Proof</th><th>Status</th><th>Review</th></tr></thead><tbody>{bankSubmissions.map(item=><tr key={item._id}><td><strong>{item.advisorName}</strong><br/><small>{item.advisorCode||"—"}</small></td><td><strong>{item.accountHolderName}</strong><br/><small>{item.bankName}</small><br/><small>Account: {item.accountNumber}</small></td><td><strong>{item.ifscCode}</strong><br/><small>{item.branchName||"—"}</small></td><td><button className="mini-btn" onClick={()=>void viewBankProof(item)}>{item.documentType}</button><br/><button className="mini-btn" style={{marginTop:6}} onClick={()=>void downloadBankPdf(item)}>Download PDF</button></td><td><span className="secure-chip">{item.status}</span>{item.adminRemarks&&<><br/><small>{item.adminRemarks}</small></>}</td><td>{item.status==="Submitted"?<><button className="mini-btn" onClick={()=>void reviewBank(item,"Approved")}>Approve</button> <button className="mini-btn danger-btn" onClick={()=>void reviewBank(item,"Rejected")}>Reject</button></>:<span>Reviewed</span>}</td></tr>)}</tbody></table></div>}
      </div>

      <div className="section admin-table-section">
        <div className="section-heading-row"><div><span className="eyebrow">ROLE MANAGEMENT</span><h2>User list</h2></div><span className="secure-chip">Admin only</span></div>

        {loading ? (
          <p>Loading users...</p>
        ) : filteredUsers.length === 0 ? (
          <p>No users found.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>User</th>
                <th>Email</th>
                <th>Code</th>
                <th>Phone</th>
                <th>Status</th>
                <th>Created</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {filteredUsers.map((user) => (
                <tr key={user._id}>
                  <td><div style={{display:"flex",alignItems:"center",gap:10}}>{user.profilePhoto?<img src={user.profilePhoto} alt="" style={{width:42,height:42,borderRadius:"50%",objectFit:"cover"}}/>:<span style={{width:42,height:42,borderRadius:"50%",display:"grid",placeItems:"center",background:"#e8f5ec",color:"#087747",fontWeight:700}}>{(user.name||"A").charAt(0)}</span>}<span>{user.name || "N/A"}</span></div></td>
                  <td>{user.email}</td>

                  <td>{user.advisorCode || "—"}</td>
                  <td>{user.phone || "—"}</td>

                  <td>
                    <select
                      className="status-select"
                      value={user.status || "active"}
                      onChange={(e) =>
                        updateStatus(user._id, e.target.value as UserStatus)
                      }
                    >
                      <option value="active">Active</option>
                      <option value="blocked">Blocked</option>
                    </select>
                  </td>

                  <td>
                    {user.createdAt
                      ? new Date(user.createdAt).toLocaleDateString()
                      : "N/A"}
                  </td>

                  <td>
                    <label style={{display:"inline-block",cursor:"pointer",marginRight:8,fontSize:12,color:"#087747"}}>{photoUpdatingId === user._id ? "Uploading..." : "Change Photo"}<input type="file" disabled={Boolean(photoUpdatingId)} accept="image/jpeg,image/png,image/webp" style={{display:"none"}} onChange={e=>{void updateAdvisorPhoto(user,e.target.files?.[0]);e.target.value="";}} /></label>
                    {user.profilePhoto && <button className="mini-btn" onClick={() => void removeAdvisorPhoto(user)} style={{marginRight:8}}>Remove Photo</button>}
                    <button
                      className="mini-btn danger-btn"
                      onClick={() => deleteUser(user._id)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </MainLayout>
  );
}