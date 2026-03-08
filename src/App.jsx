import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router-dom";
import {
  createProject,
  deleteProject,
  deleteProjectItem,
  isUsingFirestore,
  saveProjectItem,
  subscribeToProjectCollection,
  subscribeToProjects,
  updateProject,
} from "./data";

const PROJECT_STATUSES = ["Active", "On Hold", "Completed"];
const STORY_PRIORITIES = ["None", "High", "Medium", "Low"];
const STORY_STATUSES = ["To Do", "In Progress", "Done"];
const QUESTION_STATUSES = ["Pending", "Resolved"];
const RESOLUTION_TYPES = ["Direct Answer", "Follow-up Required"];
const TABS = ["Requirements", "Stories", "Questions"];
const TODAY = new Date().toISOString().slice(0, 10);

function blankProjectForm() {
  return {
    name: "",
    description: "",
    status: "Active",
    startDate: TODAY,
    targetEndDate: "",
  };
}

function blankStory(requirements = []) {
  return {
    title: "",
    asA: "",
    iWant: "",
    soThat: "",
    acceptanceCriteria: "",
    storyPoints: "",
    priority: "None",
    status: "To Do",
    linkedRequirements: requirements.length ? [requirements[0].id] : [],
  };
}

function blankContact() {
  return { name: "", title: "", email: "", organisation: "" };
}

function blankQuestion(parentQuestionId = null) {
  return {
    questionText: "",
    dateSent: TODAY,
    recipients: [],
    status: "Pending",
    responseText: "",
    dateResolved: TODAY,
    resolutionType: "Direct Answer",
    parentQuestionId,
  };
}

function useProjects() {
  const [projects, setProjects] = useState([]);
  useEffect(() => subscribeToProjects(setProjects), []);
  return projects;
}

function useProjectCollection(projectId, collectionName) {
  const [items, setItems] = useState([]);
  useEffect(() => subscribeToProjectCollection(projectId, collectionName, setItems), [projectId, collectionName]);
  return items;
}

function formatDate(value) {
  if (!value) return "Not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function truncate(text, length = 130) {
  if (!text) return "";
  return text.length > length ? `${text.slice(0, length).trim()}...` : text;
}

function stripHtml(html) {
  if (typeof document === "undefined") return html;
  const div = document.createElement("div");
  div.innerHTML = html || "";
  return div.textContent || div.innerText || "";
}

function downloadFile(name, content) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function requirementMarkdown(requirements, projectName) {
  const lines = [`# ${projectName} Requirements`, ""];
  requirements.forEach((requirement) => {
    lines.push(`## ${requirement.id}: ${requirement.title || "Untitled Requirement"}`);
    lines.push("");
    lines.push(stripHtml(requirement.body || ""));
    lines.push("");
  });
  return lines.join("\n");
}

function storiesMarkdown(stories, requirements, projectName) {
  const requirementMap = new Map(requirements.map((requirement) => [requirement.id, requirement.title]));
  const lines = [`# ${projectName} Stories`, ""];
  stories.forEach((story, index) => {
    lines.push(`## Story ${index + 1}: ${story.title || "Untitled Story"}`);
    lines.push(`- As a: ${story.asA || "-"}`);
    lines.push(`- I want: ${story.iWant || "-"}`);
    lines.push(`- So that: ${story.soThat || "-"}`);
    lines.push(`- Acceptance Criteria: ${story.acceptanceCriteria || "-"}`);
    lines.push(`- Story Points: ${story.storyPoints || "-"}`);
    lines.push(`- Priority: ${story.priority || "None"}`);
    lines.push(`- Status: ${story.status || "To Do"}`);
    lines.push(`- Linked Requirements: ${story.linkedRequirements?.map((id) => `${id}${requirementMap.get(id) ? ` (${requirementMap.get(id)})` : ""}`).join(", ") || "None"}`);
    lines.push("");
    lines.push("---");
    lines.push("");
  });
  return lines.join("\n");
}

function classNames(...values) {
  return values.filter(Boolean).join(" ");
}

function Modal({ title, children, onClose }) {
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <h2>{title}</h2>
          <button type="button" className="ghost-button" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function AppShell({ children }) {
  return (
    <div className="app-shell">
      <div className="hero-panel">
        <div>
          <p className="eyebrow">Business Analysis Workspace</p>
          <h1>BABuddy</h1>
          <p className="hero-copy">Keep requirements, stories, stakeholder clarifications, and delivery context in one working space.</p>
        </div>
        <div className="hero-badge-row">
          <span className="badge warm">MVP ready</span>
          <span className="badge subtle">{isUsingFirestore() ? "Firestore connected" : "Local mode until Firebase is configured"}</span>
        </div>
      </div>
      {children}
    </div>
  );
}

function ProjectForm({ form, onChange, onSubmit, submitLabel }) {
  return (
    <form className="stack-form" onSubmit={onSubmit}>
      <label>Name<input required value={form.name} onChange={(event) => onChange({ ...form, name: event.target.value })} /></label>
      <label>Description<textarea required rows="4" value={form.description} onChange={(event) => onChange({ ...form, description: event.target.value })} /></label>
      <div className="form-grid two-up">
        <label>Status<select value={form.status} onChange={(event) => onChange({ ...form, status: event.target.value })}>{PROJECT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
        <label>Start Date<input type="date" value={form.startDate} onChange={(event) => onChange({ ...form, startDate: event.target.value })} /></label>
      </div>
      <label>Target End Date<input type="date" value={form.targetEndDate} onChange={(event) => onChange({ ...form, targetEndDate: event.target.value })} /></label>
      <button type="submit" className="primary-button">{submitLabel}</button>
    </form>
  );
}

function HomePage({ projects }) {
  const navigate = useNavigate();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(blankProjectForm());
  const [isSaving, setIsSaving] = useState(false);

  async function handleCreate(event) {
    event.preventDefault();
    setIsSaving(true);
    const created = await createProject(form);
    setIsSaving(false);
    setShowCreate(false);
    setForm(blankProjectForm());
    navigate(`/projects/${created.id}`);
  }

  async function handleDelete(projectId, projectName) {
    const confirmed = window.confirm(`Delete ${projectName}? This removes all related requirements, stories, contacts, and questions.`);
    if (!confirmed) return;
    await deleteProject(projectId);
  }

  return (
    <AppShell>
      <section className="content-panel home-panel">
        <div className="section-heading">
          <div>
            <p className="section-kicker">Projects</p>
            <h2>Manage BA initiatives from kickoff to clarification closeout</h2>
          </div>
          <button type="button" className="primary-button" onClick={() => setShowCreate(true)}>Create New Project</button>
        </div>
        {projects.length === 0 ? <div className="empty-state"><h3>No projects yet</h3><p>Create your first BA workspace to start capturing requirements, stories, and stakeholder answers.</p></div> : <div className="project-grid">{projects.map((project) => <article key={project.id} className="project-card"><button type="button" className="card-link" onClick={() => navigate(`/projects/${project.id}`)}><div className="project-card-top"><span className="badge warm">{project.status}</span><span className="meta-text">Started {formatDate(project.startDate)}</span></div><h3>{project.name}</h3><p>{truncate(project.description)}</p></button><div className="card-footer"><Link to={`/projects/${project.id}`} className="text-link">Open workspace</Link><button type="button" className="ghost-button danger-text" onClick={() => handleDelete(project.id, project.name)}>Delete</button></div></article>)}</div>}
      </section>
      {showCreate ? <Modal title="Create project" onClose={() => setShowCreate(false)}><ProjectForm form={form} onChange={setForm} onSubmit={handleCreate} submitLabel={isSaving ? "Creating..." : "Create Project"} /></Modal> : null}
    </AppShell>
  );
}
function ProjectDetailsPage({ projects }) {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const project = useMemo(() => projects.find((entry) => entry.id === projectId), [projects, projectId]);
  const requirements = useProjectCollection(projectId, "requirements");
  const stories = useProjectCollection(projectId, "stories");
  const contacts = useProjectCollection(projectId, "contacts");
  const questions = useProjectCollection(projectId, "questions");
  const [activeTab, setActiveTab] = useState("Requirements");
  const [draftProject, setDraftProject] = useState(project || blankProjectForm());
  const [saveState, setSaveState] = useState("idle");

  useEffect(() => {
    if (project) setDraftProject(project);
  }, [project]);

  if (!project && projects.length > 0) {
    return <AppShell><section className="content-panel"><div className="empty-state"><h3>Project not found</h3><button type="button" className="primary-button" onClick={() => navigate("/")}>Back to Home</button></div></section></AppShell>;
  }

  async function handleProjectSave() {
    setSaveState("saving");
    await updateProject(projectId, {
      name: draftProject.name,
      description: draftProject.description,
      status: draftProject.status,
      startDate: draftProject.startDate,
      targetEndDate: draftProject.targetEndDate,
    });
    setSaveState("saved");
    window.setTimeout(() => setSaveState("idle"), 1500);
  }

  return (
    <AppShell>
      <section className="content-panel project-detail-panel">
        <div className="project-detail-header">
          <button type="button" className="text-link back-link" onClick={() => navigate("/")}>Back to projects</button>
          <div className="inline-fields">
            <input className="title-input" value={draftProject.name || ""} onChange={(event) => setDraftProject({ ...draftProject, name: event.target.value })} />
            <textarea className="description-input" rows="3" value={draftProject.description || ""} onChange={(event) => setDraftProject({ ...draftProject, description: event.target.value })} />
          </div>
          <div className="form-grid project-meta-grid">
            <label>Status<select value={draftProject.status || "Active"} onChange={(event) => setDraftProject({ ...draftProject, status: event.target.value })}>{PROJECT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
            <label>Start Date<input type="date" value={draftProject.startDate || ""} onChange={(event) => setDraftProject({ ...draftProject, startDate: event.target.value })} /></label>
            <label>Target End Date<input type="date" value={draftProject.targetEndDate || ""} onChange={(event) => setDraftProject({ ...draftProject, targetEndDate: event.target.value })} /></label>
          </div>
          <div className="header-actions">
            <span className="badge warm">{draftProject.status}</span>
            <button type="button" className="primary-button" onClick={handleProjectSave}>{saveState === "saving" ? "Saving..." : saveState === "saved" ? "Saved" : "Save Project Details"}</button>
          </div>
        </div>
        <div className="tab-row">{TABS.map((tab) => <button key={tab} type="button" className={classNames("tab-button", activeTab === tab && "active")} onClick={() => setActiveTab(tab)}>{tab}</button>)}</div>
        {activeTab === "Requirements" ? <RequirementsSection project={project || draftProject} requirements={requirements} /> : null}
        {activeTab === "Stories" ? <StoriesSection project={project || draftProject} requirements={requirements} stories={stories} projectId={projectId} /> : null}
        {activeTab === "Questions" ? <QuestionsSection contacts={contacts} projectId={projectId} questions={questions} /> : null}
      </section>
    </AppShell>
  );
}

function RequirementsSection({ project, requirements }) {
  const [drafts, setDrafts] = useState([]);
  const [saveState, setSaveState] = useState("idle");

  useEffect(() => setDrafts(requirements), [requirements]);

  function nextRequirementId() {
    const max = requirements.reduce((highest, requirement) => {
      const match = /REQ-(\d+)/.exec(requirement.id || "");
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0);
    return `REQ-${String(max + 1).padStart(3, "0")}`;
  }

  function updateDraft(id, updates) {
    setDrafts((current) => current.map((item) => (item.id === id ? { ...item, ...updates } : item)));
  }

  function addRequirement() {
    setDrafts((current) => [...current, { id: nextRequirementId(), title: "", body: "" }]);
  }

  async function handleSave() {
    setSaveState("saving");
    const existingIds = new Set(requirements.map((requirement) => requirement.id));
    const draftIds = new Set(drafts.map((draft) => draft.id));
    await Promise.all(drafts.map((draft) => saveProjectItem(project.id, "requirements", { id: draft.id, title: draft.title, body: draft.body }, draft.id)));
    await Promise.all(requirements.filter((requirement) => existingIds.has(requirement.id) && !draftIds.has(requirement.id)).map((requirement) => deleteProjectItem(project.id, "requirements", requirement.id)));
    setSaveState("saved");
    window.setTimeout(() => setSaveState("idle"), 1500);
  }

  return (
    <div className="section-stack">
      <div className="section-heading compact">
        <div><p className="section-kicker">Requirements</p><h3>Structured requirement items with inline rich text</h3></div>
        <div className="action-row"><button type="button" className="secondary-button" onClick={() => downloadFile(`${project.name || "project"}-requirements.md`, requirementMarkdown(drafts, project.name || "Project"))}>Export .md</button><button type="button" className="secondary-button" onClick={addRequirement}>Add Requirement</button><button type="button" className="primary-button" onClick={handleSave}>{saveState === "saving" ? "Saving..." : saveState === "saved" ? "Saved" : "Save"}</button></div>
      </div>
      {drafts.length === 0 ? <div className="empty-state subtle-state"><p>No requirements yet. Add your first requirement item to begin structuring the document.</p></div> : null}
      {drafts.map((requirement) => <div key={requirement.id} className="editor-card"><div className="editor-card-top"><span className="badge subtle">{requirement.id}</span><button type="button" className="ghost-button danger-text" onClick={() => setDrafts((current) => current.filter((entry) => entry.id !== requirement.id))}>Remove</button></div><input className="requirement-title" placeholder="Requirement title" value={requirement.title} onChange={(event) => updateDraft(requirement.id, { title: event.target.value })} /><RichTextEditor value={requirement.body} onChange={(body) => updateDraft(requirement.id, { body })} /></div>)}
    </div>
  );
}

function RichTextEditor({ value, onChange }) {
  const editorRef = useRef(null);

  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== value) editorRef.current.innerHTML = value || "";
  }, [value]);

  function run(command, commandValue = null) {
    editorRef.current?.focus();
    document.execCommand(command, false, commandValue);
    onChange(editorRef.current?.innerHTML || "");
  }

  return (
    <div className="rich-editor">
      <div className="toolbar">
        <button type="button" onClick={() => run("bold")}>B</button>
        <button type="button" onClick={() => run("italic")}>I</button>
        <button type="button" onClick={() => run("underline")}>U</button>
        <button type="button" onClick={() => run("strikeThrough")}>S</button>
        <button type="button" onClick={() => run("formatBlock", "<h1>")}>H1</button>
        <button type="button" onClick={() => run("formatBlock", "<h2>")}>H2</button>
        <button type="button" onClick={() => run("formatBlock", "<h3>")}>H3</button>
        <button type="button" onClick={() => run("formatBlock", "<p>")}>P</button>
        <button type="button" onClick={() => run("insertUnorderedList")}>Bullets</button>
        <button type="button" onClick={() => run("insertOrderedList")}>Numbers</button>
        <button type="button" onClick={() => run("indent")}>Indent</button>
        <button type="button" onClick={() => run("outdent")}>Outdent</button>
        <button type="button" onClick={() => run("insertHorizontalRule")}>Rule</button>
        <button type="button" onClick={() => run("removeFormat")}>Clear</button>
      </div>
      <div ref={editorRef} className="editor-surface" contentEditable suppressContentEditableWarning onInput={() => onChange(editorRef.current?.innerHTML || "")} />
    </div>
  );
}

function StoriesSection({ project, requirements, stories, projectId }) {
  const [storyForm, setStoryForm] = useState(blankStory(requirements));
  const [editingStory, setEditingStory] = useState(null);
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    if (!showModal) {
      setStoryForm(blankStory(requirements));
      setEditingStory(null);
    }
  }, [requirements, showModal]);

  function openForEdit(story) {
    setEditingStory(story);
    setStoryForm({ ...story, storyPoints: story.storyPoints ?? "", linkedRequirements: story.linkedRequirements || [] });
    setShowModal(true);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    await saveProjectItem(projectId, "stories", { ...storyForm, storyPoints: storyForm.storyPoints === "" ? null : Number(storyForm.storyPoints) }, editingStory?.id || null);
    setShowModal(false);
  }

  async function handleDelete(story) {
    if (!window.confirm(`Delete story \"${story.title}\"?`)) return;
    await deleteProjectItem(projectId, "stories", story.id);
  }
  return (
    <div className="section-stack">
      <div className="section-heading compact">
        <div><p className="section-kicker">Stories</p><h3>Track user stories and map them back to requirement IDs</h3></div>
        <div className="action-row"><button type="button" className="secondary-button" onClick={() => downloadFile(`${project.name || "project"}-stories.md`, storiesMarkdown(stories, requirements, project.name || "Project"))}>Export All Stories .md</button><button type="button" className="primary-button" onClick={() => setShowModal(true)}>Create Story</button></div>
      </div>
      {stories.length === 0 ? <div className="empty-state subtle-state"><p>No stories yet. Create a user story to tie analysis work to delivery outcomes.</p></div> : <div className="story-grid">{stories.map((story) => <article key={story.id} className="story-card"><div className="story-card-top"><span className="badge warm">{story.status}</span><span className="badge subtle">{story.priority || "None"}</span></div><h4>{story.title}</h4><p><strong>As a</strong> {story.asA || "-"}</p><p><strong>I want</strong> {story.iWant || "-"}</p><p><strong>So that</strong> {story.soThat || "-"}</p><p><strong>Acceptance Criteria</strong> {truncate(story.acceptanceCriteria || "-", 180)}</p><p className="meta-text">Story Points: {story.storyPoints ?? "-"}</p><p className="meta-text">Linked Requirements: {story.linkedRequirements?.join(", ") || "None"}</p><div className="card-footer left-aligned"><button type="button" className="text-link" onClick={() => openForEdit(story)}>Edit</button><button type="button" className="ghost-button danger-text" onClick={() => handleDelete(story)}>Delete</button></div></article>)}</div>}
      {showModal ? <Modal title={editingStory ? "Edit story" : "Create story"} onClose={() => setShowModal(false)}><form className="stack-form" onSubmit={handleSubmit}><label>Title<input required value={storyForm.title} onChange={(event) => setStoryForm({ ...storyForm, title: event.target.value })} /></label><div className="form-grid three-up"><label>As a<input value={storyForm.asA} onChange={(event) => setStoryForm({ ...storyForm, asA: event.target.value })} /></label><label>I want<input value={storyForm.iWant} onChange={(event) => setStoryForm({ ...storyForm, iWant: event.target.value })} /></label><label>So that<input value={storyForm.soThat} onChange={(event) => setStoryForm({ ...storyForm, soThat: event.target.value })} /></label></div><label>Acceptance Criteria<textarea rows="5" value={storyForm.acceptanceCriteria} onChange={(event) => setStoryForm({ ...storyForm, acceptanceCriteria: event.target.value })} /></label><div className="form-grid three-up"><label>Story Points<input type="number" min="0" value={storyForm.storyPoints} onChange={(event) => setStoryForm({ ...storyForm, storyPoints: event.target.value })} /></label><label>Priority<select value={storyForm.priority} onChange={(event) => setStoryForm({ ...storyForm, priority: event.target.value })}>{STORY_PRIORITIES.map((priority) => <option key={priority} value={priority}>{priority}</option>)}</select></label><label>Status<select value={storyForm.status} onChange={(event) => setStoryForm({ ...storyForm, status: event.target.value })}>{STORY_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></label></div><fieldset><legend>Linked Requirements</legend><div className="checkbox-grid">{requirements.length === 0 ? <p className="meta-text">Add requirements first to link them here.</p> : null}{requirements.map((requirement) => <label key={requirement.id} className="checkbox-row"><input type="checkbox" checked={storyForm.linkedRequirements.includes(requirement.id)} onChange={(event) => { const next = event.target.checked ? [...storyForm.linkedRequirements, requirement.id] : storyForm.linkedRequirements.filter((id) => id !== requirement.id); setStoryForm({ ...storyForm, linkedRequirements: next }); }} /><span>{requirement.id} - {requirement.title || "Untitled Requirement"}</span></label>)}</div></fieldset><button type="submit" className="primary-button">{editingStory ? "Save Story" : "Create Story"}</button></form></Modal> : null}
    </div>
  );
}

function QuestionsSection({ contacts, projectId, questions }) {
  const [contactForm, setContactForm] = useState(blankContact());
  const [editingContact, setEditingContact] = useState(null);
  const [showContactModal, setShowContactModal] = useState(false);
  const [questionForm, setQuestionForm] = useState(blankQuestion());
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [showQuestionModal, setShowQuestionModal] = useState(false);
  const [resolveQuestion, setResolveQuestion] = useState(null);
  const [resolveForm, setResolveForm] = useState({ responseText: "", dateResolved: TODAY, resolutionType: "Direct Answer" });
  const [expandedIds, setExpandedIds] = useState({});
  const contactMap = useMemo(() => new Map(contacts.map((contact) => [contact.id, contact])), [contacts]);

  function openContactModal(contact = null) {
    setEditingContact(contact);
    setContactForm(contact || blankContact());
    setShowContactModal(true);
  }

  function openQuestionModal(question = null, parentQuestionId = null) {
    setEditingQuestion(question);
    setQuestionForm(question || blankQuestion(parentQuestionId));
    setShowQuestionModal(true);
  }

  const questionTree = useMemo(() => {
    const map = new Map(questions.map((question) => [question.id, { ...question, children: [] }]));
    const roots = [];
    map.forEach((question) => {
      if (question.parentQuestionId && map.has(question.parentQuestionId)) {
        map.get(question.parentQuestionId).children.push(question);
      } else {
        roots.push(question);
      }
    });
    return roots;
  }, [questions]);

  async function saveContact(event) {
    event.preventDefault();
    await saveProjectItem(projectId, "contacts", contactForm, editingContact?.id || null);
    setShowContactModal(false);
  }

  async function saveQuestion(event) {
    event.preventDefault();
    await saveProjectItem(projectId, "questions", questionForm, editingQuestion?.id || null);
    setShowQuestionModal(false);
  }

  async function submitResolution(event) {
    event.preventDefault();
    await saveProjectItem(projectId, "questions", { ...resolveQuestion, status: "Resolved", responseText: resolveForm.responseText, dateResolved: resolveForm.dateResolved, resolutionType: resolveForm.resolutionType }, resolveQuestion.id);
    setResolveQuestion(null);
  }

  async function removeContact(contact) {
    if (!window.confirm(`Delete contact \"${contact.name}\"?`)) return;
    await deleteProjectItem(projectId, "contacts", contact.id);
  }

  async function removeQuestion(question) {
    if (!window.confirm("Delete this question?")) return;
    const toDelete = collectQuestionIds(question, questions);
    await Promise.all(toDelete.map((id) => deleteProjectItem(projectId, "questions", id)));
  }

  function visibleRoots(status) {
    return questionTree.filter((question) => question.status === status);
  }

  return (
    <div className="section-stack">
      <div className="section-heading compact">
        <div><p className="section-kicker">Questions and Clarifications</p><h3>Manage contacts, pending answers, resolutions, and follow-ups</h3></div>
        <div className="action-row"><button type="button" className="secondary-button" onClick={() => openContactModal()}>Manage Contacts</button><button type="button" className="primary-button" onClick={() => openQuestionModal()}>Create Question</button></div>
      </div>
      <section className="contacts-panel"><div className="subheading-row"><h4>Project Contacts</h4><button type="button" className="text-link" onClick={() => openContactModal()}>Add Contact</button></div>{contacts.length === 0 ? <p className="meta-text">No contacts added yet.</p> : null}<div className="contact-list">{contacts.map((contact) => <article key={contact.id} className="contact-card"><div><strong>{contact.name}</strong><p>{contact.title || "No title"}</p><p>{contact.organisation || "No organisation"}</p><p>{contact.email || "No email"}</p></div><div className="card-footer left-aligned"><button type="button" className="text-link" onClick={() => openContactModal(contact)}>Edit</button><button type="button" className="ghost-button danger-text" onClick={() => removeContact(contact)}>Delete</button></div></article>)}</div></section>
      <div className="question-columns">{QUESTION_STATUSES.map((status) => <section key={status} className="question-column"><div className="subheading-row"><h4>{status}</h4><span className="badge subtle">{visibleRoots(status).length} top-level</span></div>{visibleRoots(status).length === 0 ? <p className="meta-text">No {status.toLowerCase()} questions.</p> : null}{visibleRoots(status).map((question) => <QuestionCard key={question.id} question={question} contactMap={contactMap} expandedIds={expandedIds} onToggleExpand={(id) => setExpandedIds((current) => ({ ...current, [id]: !current[id] }))} onEdit={(item) => openQuestionModal(item)} onDelete={removeQuestion} onResolve={(item) => { setResolveQuestion(item); setResolveForm({ responseText: item.responseText || "", dateResolved: item.dateResolved || TODAY, resolutionType: item.resolutionType || "Direct Answer" }); }} onFollowUp={(item) => openQuestionModal(null, item.id)} statusFilter={status} />)}</section>)}</div>
      {showContactModal ? <Modal title={editingContact ? "Edit contact" : "Add contact"} onClose={() => setShowContactModal(false)}><form className="stack-form" onSubmit={saveContact}><label>Name<input required value={contactForm.name} onChange={(event) => setContactForm({ ...contactForm, name: event.target.value })} /></label><label>Title<input value={contactForm.title} onChange={(event) => setContactForm({ ...contactForm, title: event.target.value })} /></label><label>Email<input type="email" value={contactForm.email} onChange={(event) => setContactForm({ ...contactForm, email: event.target.value })} /></label><label>Organisation<input value={contactForm.organisation} onChange={(event) => setContactForm({ ...contactForm, organisation: event.target.value })} /></label><button type="submit" className="primary-button">{editingContact ? "Save Contact" : "Add Contact"}</button></form></Modal> : null}
      {showQuestionModal ? <Modal title={editingQuestion ? "Edit question" : questionForm.parentQuestionId ? "Create follow-up question" : "Create question"} onClose={() => setShowQuestionModal(false)}><form className="stack-form" onSubmit={saveQuestion}><label>Question Text<textarea required rows="4" value={questionForm.questionText} onChange={(event) => setQuestionForm({ ...questionForm, questionText: event.target.value })} /></label><div className="form-grid two-up"><label>Date Sent<input type="date" value={questionForm.dateSent} onChange={(event) => setQuestionForm({ ...questionForm, dateSent: event.target.value })} /></label><label>Status<select value={questionForm.status} onChange={(event) => setQuestionForm({ ...questionForm, status: event.target.value })}>{QUESTION_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></label></div><fieldset><legend>Recipients</legend><div className="checkbox-grid">{contacts.length === 0 ? <p className="meta-text">Add contacts first so questions can target recipients.</p> : null}{contacts.map((contact) => <label key={contact.id} className="checkbox-row"><input type="checkbox" checked={questionForm.recipients.includes(contact.id)} onChange={(event) => { const next = event.target.checked ? [...questionForm.recipients, contact.id] : questionForm.recipients.filter((id) => id !== contact.id); setQuestionForm({ ...questionForm, recipients: next }); }} /><span>{contact.name}</span></label>)}</div></fieldset>{questionForm.status === "Resolved" ? <><label>Response Text<textarea rows="4" value={questionForm.responseText} onChange={(event) => setQuestionForm({ ...questionForm, responseText: event.target.value })} /></label><div className="form-grid two-up"><label>Date Resolved<input type="date" value={questionForm.dateResolved} onChange={(event) => setQuestionForm({ ...questionForm, dateResolved: event.target.value })} /></label><label>Resolution Type<select value={questionForm.resolutionType} onChange={(event) => setQuestionForm({ ...questionForm, resolutionType: event.target.value })}>{RESOLUTION_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></label></div></> : null}<button type="submit" className="primary-button">{editingQuestion ? "Save Question" : "Create Question"}</button></form></Modal> : null}
      {resolveQuestion ? <Modal title="Resolve question" onClose={() => setResolveQuestion(null)}><form className="stack-form" onSubmit={submitResolution}><p className="info-panel">{resolveQuestion.questionText}</p><label>Response Text<textarea required rows="5" value={resolveForm.responseText} onChange={(event) => setResolveForm({ ...resolveForm, responseText: event.target.value })} /></label><div className="form-grid two-up"><label>Date Resolved<input type="date" value={resolveForm.dateResolved} onChange={(event) => setResolveForm({ ...resolveForm, dateResolved: event.target.value })} /></label><label>Resolution Type<select value={resolveForm.resolutionType} onChange={(event) => setResolveForm({ ...resolveForm, resolutionType: event.target.value })}>{RESOLUTION_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></label></div><button type="submit" className="primary-button">Mark as Resolved</button></form></Modal> : null}
    </div>
  );
}
function QuestionCard({ question, contactMap, expandedIds, onToggleExpand, onEdit, onDelete, onResolve, onFollowUp, statusFilter }) {
  const children = (question.children || []).filter((child) => child.status === statusFilter);
  const expanded = Boolean(expandedIds[question.id]);
  const recipientNames = question.recipients?.map((id) => contactMap.get(id)?.name || "Unknown contact") || [];

  return (
    <article className="question-card">
      <div className="question-card-top"><button type="button" className="text-link align-left" onClick={() => onToggleExpand(question.id)}>{expanded ? "Hide" : "Expand"}</button><span className="badge subtle">{children.length} child</span></div>
      <p className="question-text">{truncate(question.questionText, 140)}</p>
      <p className="meta-text">Sent {formatDate(question.dateSent)}</p>
      <p className="meta-text">Recipients: {recipientNames.join(", ") || "None selected"}</p>
      {expanded ? <div className="question-detail"><p>{question.questionText}</p>{question.status === "Resolved" ? <div className="resolution-box"><p><strong>Response:</strong> {question.responseText || "No response captured."}</p><p><strong>Date Resolved:</strong> {formatDate(question.dateResolved)}</p><p><strong>Resolution Type:</strong> {question.resolutionType || "-"}</p></div> : null}<div className="card-footer left-aligned wrap-actions"><button type="button" className="text-link" onClick={() => onEdit(question)}>Edit</button>{question.status === "Pending" ? <button type="button" className="text-link" onClick={() => onResolve(question)}>Mark as Resolved</button> : null}{question.status === "Resolved" && question.resolutionType === "Follow-up Required" ? <button type="button" className="text-link" onClick={() => onFollowUp(question)}>Create Follow-up Question</button> : null}<button type="button" className="ghost-button danger-text" onClick={() => onDelete(question)}>Delete</button></div>{children.length > 0 ? <div className="nested-questions">{children.map((child) => <QuestionCard key={child.id} question={child} contactMap={contactMap} expandedIds={expandedIds} onToggleExpand={onToggleExpand} onEdit={onEdit} onDelete={onDelete} onResolve={onResolve} onFollowUp={onFollowUp} statusFilter={statusFilter} />)}</div> : null}</div> : null}
    </article>
  );
}

function collectQuestionIds(question, allQuestions) {
  const children = allQuestions.filter((entry) => entry.parentQuestionId === question.id);
  return [question.id, ...children.flatMap((child) => collectQuestionIds(child, allQuestions))];
}

export default function App() {
  const projects = useProjects();
  return (
    <Routes>
      <Route path="/" element={<HomePage projects={projects} />} />
      <Route path="/projects/:projectId" element={<ProjectDetailsPage projects={projects} />} />
    </Routes>
  );
}
