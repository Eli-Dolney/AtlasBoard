import type { LayoutStyle } from './boardLayouts'

// Built-in mind map templates, written as indented outlines:
//   two spaces per level
//   "> text"        a sticky note attached to the branch above it
//   "Title [ ]"     a checklist; the lines under it are its items
// `links` are dashed cross-links between two labels in the same template.

export type TemplateCategory = 'Second brain' | 'Planning' | 'Life' | 'Work' | 'Learning' | 'Thinking' | 'Creative'

export const TEMPLATE_CATEGORIES: TemplateCategory[] = ['Second brain', 'Planning', 'Life', 'Work', 'Learning', 'Thinking', 'Creative']

export type TemplateDef = {
  id: string
  name: string
  description: string
  icon: string
  category: TemplateCategory
  layout: LayoutStyle
  outline: string
  links?: [from: string, to: string, label?: string][]
}

export const TEMPLATE_DEFS: TemplateDef[] = [
  // ───────────── Second brain ─────────────
  {
    id: 'second-brain',
    name: 'Second Brain (PARA)',
    description: 'Inbox, Projects, Areas, Resources and Archive, with the rhythm that keeps them alive',
    icon: '🧠',
    category: 'Second brain',
    layout: 'mindmap',
    outline: `
🧠 Second Brain
  📥 Inbox
    Quick captures
    Links to read
    Voice notes
    Screenshots
  🚀 Projects
    > Anything with a finish line and a deadline
    Active project
      Outcome
      Next action
      Notes & sources
    Up next
    Waiting / blocked
  🌱 Areas
    > Ongoing responsibilities with a standard to keep
    Health
    Money
    Home
    Family & friends
    Work
    Growth
  📚 Resources
    > Topics you keep coming back to
    Topics I study
    Book notes
    People & conversations
    Quotes & ideas
    How-tos & checklists
  🗄️ Archive
    Finished projects
    Paused areas
    Old resources
  🧭 Maps of content
    Index of topics
    Open questions
    Evergreen notes
    Connections I noticed
  🔁 Rhythm
    Daily capture
    Weekly review
    Monthly prune
`,
    links: [
      ['📥 Inbox', '🚀 Projects', 'sort'],
      ['Weekly review', '📥 Inbox', 'empties'],
      ['Book notes', 'Evergreen notes', 'distil'],
      ['Active project', 'Finished projects', 'when done'],
      ['Topics I study', 'Index of topics'],
    ],
  },
  {
    id: 'zettelkasten',
    name: 'Zettelkasten',
    description: 'Fleeting, literature and permanent notes, and how one becomes the next',
    icon: '🗃️',
    category: 'Second brain',
    layout: 'mindmap',
    outline: `
🗃️ Zettelkasten
  ✏️ Fleeting notes
    Capture anything
    Review within two days
    Keep, convert or delete
  📖 Literature notes
    One source per note
    In my own words
    Page or timestamp
    What surprised me
  💎 Permanent notes
    One idea per note
    Understandable on its own
    Titled as a claim
    Linked to another note
  🔗 Link types
    Supports
    Contradicts
    Extends
    Example of
  🧭 Structure notes
    Topic hubs
    Lines of thought
    Open questions
  ✍️ Output
    Essay drafts
    Talks & videos
    Project ideas
`,
    links: [
      ['✏️ Fleeting notes', '💎 Permanent notes', 'refine'],
      ['📖 Literature notes', '💎 Permanent notes', 'distil'],
      ['💎 Permanent notes', '🧭 Structure notes', 'collect'],
      ['🧭 Structure notes', '✍️ Output', 'draft from'],
    ],
  },
  {
    id: 'knowledge-base',
    name: 'Topic Map',
    description: 'Everything you know about one subject: core ideas, sources, connections, open questions',
    icon: '📚',
    category: 'Second brain',
    layout: 'mindmap',
    outline: `
📚 Topic: (name it)
  🌟 Core ideas
    Definition in one sentence
    Key principles
    Mental models
    Common misconceptions
  🧩 Building blocks
    Terms & vocabulary
    Formulas & rules
    Tools
    People & schools of thought
  🔗 Connections
    Related topics
    Prerequisites
    Where it is applied
    What it contradicts
  📎 Sources
    Books
    Papers & articles
    Videos & courses
    Experts to follow
  ❓ Open questions
    What I do not understand yet
    What to test
    Who to ask
  ✅ Use it
    Explain it to someone
    Small project
    Notes to write up
`,
    links: [['❓ Open questions', '📎 Sources', 'look in']],
  },
  {
    id: 'people-map',
    name: 'People Map',
    description: 'A personal CRM: who matters, what they care about, and when you last talked',
    icon: '🤝',
    category: 'Second brain',
    layout: 'mindmap',
    outline: `
🤝 My people
  👨‍👩‍👧 Family
    Birthdays
    Check-in rhythm
    Gift ideas
  🧑‍🤝‍🧑 Close friends
    Last time we talked
    What they care about
    Plans to make
  💼 Work network
    Mentors
    Peers
    People I can help
  🌱 New connections
    Met recently
    Follow up with
    Introductions to make
  🎁 Giving
    Favours owed
    Thank-yous to send
    Ways to help
  🗓️ Rhythm
    Weekly: one message
    Monthly: one coffee
    Yearly: birthdays & holidays
`,
  },

  // ───────────── Planning ─────────────
  {
    id: 'brain-dump',
    name: 'Brain Dump',
    description: 'Get everything out of your head, then give each thing one home',
    icon: '🌀',
    category: 'Planning',
    layout: 'mindmap',
    outline: `
🧠 Brain Dump
  🔴 Urgent
    Do today
    Overdue
    Blocking someone
    Stressing me out
  🟡 This week
    Must do
    Should do
    Want to do
    Waiting for
  🟢 Later
    Next week
    This month
    Someday
    Maybe never
  💭 Loose thoughts
    Ideas
    Worries
    Questions
    Notes to self
  ✂️ Sort it
    > Dump first. Then give each item one home.
    Do (under two minutes)
    Schedule
    Delegate
    Drop
`,
  },
  {
    id: 'weekly-focus',
    name: 'Weekly Focus',
    description: 'Three priorities, the shape of the week, and what you are deliberately not doing',
    icon: '📆',
    category: 'Planning',
    layout: 'mindmap',
    outline: `
📆 This Week
  🎯 Top 3
    Priority 1
    Priority 2
    Priority 3
  🗓️ Mon – Wed
    Morning focus
    Afternoon tasks
    Evening wind-down
  🗓️ Thu – Fri
    Morning focus
    Afternoon tasks
    Wrap up the week
  🏖️ Weekend
    Family time
    Personal project
    Rest & recharge
  🚫 Not this week
    Parked on purpose
    Say no to
`,
  },
  {
    id: 'weekly-review',
    name: 'Weekly Review',
    description: 'Get clear, get current, look ahead. Checklists you can tick off on the map',
    icon: '🔁',
    category: 'Planning',
    layout: 'mindmap',
    outline: `
🔁 Weekly Review
  🧹 Get clear [ ]
    Empty the inbox
    Process loose notes
    Clear downloads & desktop
    Review last week's calendar
  👀 Get current [ ]
    Review active projects
    Check waiting-for items
    Look at the next two weeks
    Update task lists
  🏆 Wins
    What went well
    What I finished
    Who helped
  🧗 Friction
    What dragged
    What I avoided
    What to change
  🎯 Next week
    Top 3 outcomes
    Hard thing first
    Time blocked
  🌱 Bigger picture
    Goals check
    Habits check
    Someday / maybe
`,
  },
  {
    id: 'goal-planning',
    name: 'Goal Plan',
    description: 'One goal broken into milestones, habits, obstacles and how you will track it',
    icon: '🎯',
    category: 'Planning',
    layout: 'mindmap',
    outline: `
🎯 Goal: (name it)
  🌄 Vision
    What done looks like
    Why it matters
    Deadline
  🪜 Milestones
    Milestone 1
    Milestone 2
    Milestone 3
    Finish line
  🔁 Habits
    Daily action
    Weekly action
    Trigger & reward
  🧱 Obstacles
    Likely blockers
    If-then plans
    What I will stop doing
  🤝 Support
    Accountability partner
    Skills to learn
    Resources needed
  📊 Tracking
    Lead measure
    Lag measure
    Review rhythm
`,
    links: [['🧱 Obstacles', '🔁 Habits', 'shape']],
  },
  {
    id: 'year-plan',
    name: 'Year Plan',
    description: 'A theme, four quarters, and the areas of life you want to move',
    icon: '🗓️',
    category: 'Planning',
    layout: 'mindmap',
    outline: `
🗓️ My Year
  🧭 Theme
    One word for the year
    More of
    Less of
  Q1 · Jan – Mar
    Focus
    Key project
    Milestone
  Q2 · Apr – Jun
    Focus
    Key project
    Milestone
  Q3 · Jul – Sep
    Focus
    Key project
    Milestone
  Q4 · Oct – Dec
    Focus
    Key project
    Milestone
  🌱 Areas
    Health
    Relationships
    Work
    Money
    Learning
  🎉 Look forward to
    Trips
    Events
    Celebrations
`,
  },
  {
    id: 'personal-productivity',
    name: 'My System',
    description: 'How you run your days: goals, time, tools, energy and play',
    icon: '⚡',
    category: 'Planning',
    layout: 'mindmap',
    outline: `
⚡ My System
  🎯 Goals
    This quarter
    This year
    Long-term vision
  📅 Time
    Daily routine
    Weekly planning
    Time blocks
    Deep work hours
  🏠 Life areas
    Health & fitness
    Relationships
    Career
    Money
    Growth
  🧰 Tools
    Capture
    Calendar
    Task list
    Notes
  🔋 Energy
    Sleep
    Movement
    Breaks
    What drains me
  🎨 Play
    Hobbies
    Creative projects
    Travel
`,
  },
  {
    id: 'habit-system',
    name: 'Habit Builder',
    description: 'Design one habit: identity, cue, routine, reward and a recovery plan',
    icon: '🔂',
    category: 'Planning',
    layout: 'mindmap',
    outline: `
🔂 Habit: (name it)
  🪪 Identity
    I am the kind of person who…
    Why this matters
  🔔 Cue
    Time
    Place
    After I…
  ⚙️ Routine
    Two-minute version
    Full version
    Bad-day version
  🎁 Reward
    Immediate reward
    Track the streak
  🧱 Environment
    Make it obvious
    Remove friction
    Hide the temptation
  🛟 Recovery
    Never miss twice
    If I slip, then…
`,
  },
  {
    id: 'trip-planner',
    name: 'Trip Planner',
    description: 'Bookings, itinerary, places to eat, and packing lists you can tick off',
    icon: '✈️',
    category: 'Planning',
    layout: 'mindmap',
    outline: `
✈️ Trip: (where)
  📅 Basics
    Dates
    Budget
    Who is coming
  🧳 Bookings
    Flights
    Stay
    Transport
    Insurance
  📍 Itinerary
    Day 1
    Day 2
    Day 3
    Free day
  🍜 Food & places
    Must eat
    Must see
    If it rains
  🎒 Packing [ ]
    Passport & documents
    Chargers & adapters
    Clothes for the weather
    Medication
  ✅ Before leaving [ ]
    Check in online
    Share the itinerary
    Hold mail & water plants
    Download offline maps
`,
  },

  // ───────────── Life ─────────────
  {
    id: 'life-dashboard',
    name: 'Life Dashboard',
    description: 'One hub for work, school, family, YouTube, personal life and ideas',
    icon: '🏠',
    category: 'Life',
    layout: 'mindmap',
    outline: `
🏠 My Life
  💼 Work
    Current projects
    Meetings
    Deadlines
    People
  📚 School
    Classes
    Homework
    Exams
    Study notes
  👨‍👩‍👧 Family
    Kids' activities
    Family events
    Home tasks
    Quality time
  🎬 YouTube
    Video ideas
    In production
    Upload schedule
    Analytics
  🌟 Personal
    Health
    Hobbies
    Learning
    Rest
  💡 Ideas
    Brain dump
    Someday / maybe
    To research
    Inspiration
`,
  },
  {
    id: 'life-wheel',
    name: 'Wheel of Life',
    description: 'Score eight areas of life, picture a ten, and pick one small step for each',
    icon: '☸️',
    category: 'Life',
    layout: 'radial',
    outline: `
☸️ Wheel of Life
  💪 Health
    Score now / 10
    What a 10 looks like
    One small step
  ❤️ Relationships
    Score now / 10
    What a 10 looks like
    One small step
  💼 Career
    Score now / 10
    What a 10 looks like
    One small step
  💰 Money
    Score now / 10
    What a 10 looks like
    One small step
  🌱 Growth
    Score now / 10
    What a 10 looks like
    One small step
  🎉 Fun
    Score now / 10
    What a 10 looks like
    One small step
  🏡 Home
    Score now / 10
    What a 10 looks like
    One small step
  🧭 Purpose
    Score now / 10
    What a 10 looks like
    One small step
`,
  },
  {
    id: 'home-family',
    name: 'Household Hub',
    description: 'Kids, chores, money, the family calendar and health in one place',
    icon: '🏡',
    category: 'Life',
    layout: 'mindmap',
    outline: `
🏡 Household
  🧒 Kids
    School
    Activities
    Appointments
    Milestones
  🧹 Running the house
    Weekly chores
    Meal plan
    Shopping list
    Repairs
  💸 Money
    Bills
    Budget
    Savings goals
  📅 Calendar
    This week
    Birthdays
    Holidays
  ❤️ Together
    Date nights
    Family traditions
    Trips to plan
  🩺 Health
    Doctors
    Medication
    Emergency contacts
`,
  },
  {
    id: 'money-map',
    name: 'Money Map',
    description: 'Income, spending, savings, debt and the check-ins that keep it tidy',
    icon: '💰',
    category: 'Life',
    layout: 'mindmap',
    outline: `
💰 Money
  📥 Income
    Salary
    Side income
    Other
  📤 Spending
    Fixed bills
    Food & household
    Fun
    Subscriptions to cut
  🏦 Savings
    Emergency fund
    Short-term goals
    Big purchases
  📈 Long term
    Retirement
    Accounts I hold
    Review date
  💳 Debt
    Balances
    Rates
    Payoff order
  🗓️ Rhythm
    Weekly check-in
    Monthly budget review
    Yearly tidy-up
`,
  },
  {
    id: 'health-fitness',
    name: 'Health Map',
    description: 'Movement, food, sleep, mind and check-ups, with what you track',
    icon: '💪',
    category: 'Life',
    layout: 'mindmap',
    outline: `
💪 Health
  🏃 Movement
    Strength
    Cardio
    Mobility
    Weekly schedule
  🥗 Food
    Go-to meals
    Shopping staples
    Water
  😴 Sleep
    Bedtime
    Wind-down routine
    Screens off
  🧘 Mind
    Stress outlets
    Time outside
    People who recharge me
  🩺 Check-ups
    Doctor
    Dentist
    Eyes
  📊 Track
    Energy
    Measurements
    Personal bests
`,
  },

  // ───────────── Work ─────────────
  {
    id: 'project-management',
    name: 'Project Hub',
    description: 'Outcome, plan, people, work in flight, risks and how you communicate',
    icon: '📋',
    category: 'Work',
    layout: 'mindmap',
    outline: `
📋 Project: (name)
  🎯 Outcome
    Problem we are solving
    What done looks like
    Out of scope
  🗺️ Plan
    Milestones
    Timeline
    Dependencies
    Budget
  👥 People
    Owner
    Team
    Stakeholders
    Who decides
  ⚡ Work
    Now
    Next
    Later
    Blocked
  ⚠️ Risks
    What could go wrong
    Early warning signs
    Plan B
  📣 Communication
    Status updates
    Meeting rhythm
    Decision log
  🔄 Review
    What worked
    What to change
    Next steps
`,
    links: [['Blocked', '⚠️ Risks', 'feeds'], ['Dependencies', 'Blocked']],
  },
  {
    id: 'product-launch',
    name: 'Product Launch',
    description: 'Positioning, assets, channels, timeline and a launch-day checklist',
    icon: '🚀',
    category: 'Work',
    layout: 'mindmap',
    outline: `
🚀 Launch: (product)
  🎯 Positioning
    Who it is for
    Problem it solves
    Why us
    One-line pitch
  📦 Product
    Must-have for launch
    Nice-to-have
    Known issues
    Pricing
  📣 Channels
    Email list
    Social
    Communities
    Partners & press
  🧾 Assets
    Landing page
    Demo video
    Screenshots
    FAQ
  🗓️ Timeline
    Pre-launch: build the list
    Launch day
    Week after: follow up
  ✅ Launch day [ ]
    Test sign-up & payment one last time
    Publish the page
    Send the announcement
    Post on every channel
    Reply to every comment
  📊 After
    Numbers to watch
    Feedback themes
    What to build next
`,
    links: [['One-line pitch', 'Landing page', 'drives']],
  },
  {
    id: 'business-structured',
    name: 'Business Overview',
    description: 'Direction, customers, offer, operations, finance, team and growth',
    icon: '🏢',
    category: 'Work',
    layout: 'mindmap',
    outline: `
🏢 Business
  🧭 Direction
    Mission
    Vision
    Values
    This year's goals
  🧑‍💼 Customers
    Who they are
    What they need
    How they find us
    Why they stay
  📦 Offer
    Products & services
    Pricing
    What makes it different
  ⚙️ Operations
    Key processes
    Suppliers
    Tools
    Quality
  💰 Finance
    Revenue streams
    Costs
    Cash runway
  👥 Team
    Roles
    Gaps
    Culture
  📈 Growth
    Marketing
    Partnerships
    New markets
`,
  },
  {
    id: 'business-model-canvas',
    name: 'Business Model Canvas',
    description: 'The nine building blocks of a business model on one map',
    icon: '🧩',
    category: 'Work',
    layout: 'radial',
    outline: `
🧩 Business Model
  👤 Customer segments
    Primary
    Secondary
  🎁 Value propositions
    Pain relieved
    Gain created
  📣 Channels
    Awareness
    Purchase
    Delivery
  🤝 Relationships
    Acquire
    Keep
    Grow
  💵 Revenue streams
    What they pay for
    How they pay
  🔑 Key resources
    People
    Tech & IP
    Capital
  ⚙️ Key activities
    Build
    Sell
    Support
  🤲 Key partners
    Suppliers
    Allies
  🧾 Cost structure
    Fixed
    Variable
`,
  },
  {
    id: 'swot-analysis',
    name: 'SWOT Analysis',
    description: 'Strengths, weaknesses, opportunities, threats, and the moves they point to',
    icon: '🔍',
    category: 'Work',
    layout: 'mindmap',
    outline: `
🔍 SWOT
  💪 Strengths
    What we do well
    Unique resources
    What others praise
  🚀 Opportunities
    Market trends
    Unmet needs
    New technology
  🧭 So what?
    Use strengths to take opportunities
    Fix weaknesses that invite threats
    Top 3 moves
  ⚠️ Threats
    Competitors
    Market shifts
    Dependencies
  🩹 Weaknesses
    Where we fall short
    Resource gaps
    What customers complain about
`,
    links: [
      ['💪 Strengths', 'Use strengths to take opportunities'],
      ['🚀 Opportunities', 'Use strengths to take opportunities'],
      ['🩹 Weaknesses', 'Fix weaknesses that invite threats'],
      ['⚠️ Threats', 'Fix weaknesses that invite threats'],
    ],
  },
  {
    id: 'okrs',
    name: 'OKRs',
    description: 'Three objectives, measurable key results, and a check-in rhythm',
    icon: '🥅',
    category: 'Work',
    layout: 'tree',
    outline: `
🥅 OKRs: (quarter)
  Objective 1
    Key result 1
    Key result 2
    Key result 3
    Initiatives
  Objective 2
    Key result 1
    Key result 2
    Key result 3
    Initiatives
  Objective 3
    Key result 1
    Key result 2
    Key result 3
    Initiatives
  📊 Check-ins
    Weekly confidence score
    Blockers
    Mid-quarter review
  🧾 Scoring
    What we hit
    What we learned
    Carry over or drop
`,
  },
  {
    id: 'meeting-notes',
    name: 'Meeting Notes',
    description: 'Agenda, discussion, decisions and an action list that does not get lost',
    icon: '📝',
    category: 'Work',
    layout: 'mindmap',
    outline: `
📝 Meeting: (topic)
  ℹ️ Details
    Date
    Attendees
    Goal of the meeting
  📋 Agenda
    Item 1
    Item 2
    Item 3
  💬 Discussion
    Key points
    Open questions
    Parking lot
  ✅ Decisions
    Decision 1
    Decision 2
  🎬 Actions [ ]
    Who · what · by when
    Who · what · by when
    Who · what · by when
  ⏭️ Follow-up
    Send the notes
    Next meeting date
`,
  },
  {
    id: 'org-chart',
    name: 'Org Chart',
    description: 'Who reports to whom, laid out top-down',
    icon: '🏛️',
    category: 'Work',
    layout: 'org',
    outline: `
🏛️ Founder / CEO
  Operations lead
    Finance
    People
    Office & tools
  Product lead
    Designer
    Engineer
    Engineer
  Growth lead
    Marketing
    Sales
    Support
`,
  },
  {
    id: 'timeline',
    name: 'Roadmap',
    description: 'Done, now, next and later, with the milestones and risks along the way',
    icon: '🛣️',
    category: 'Work',
    layout: 'tree',
    outline: `
🛣️ Roadmap
  ✅ Done
    Shipped item
    Shipped item
  🔨 Now
    In progress 1
    In progress 2
    Definition of done
  ⏭️ Next
    Planned 1
    Planned 2
    Needs a decision
  🔭 Later
    Idea 1
    Idea 2
    Big bet
  🏁 Milestones
    Milestone & date
    Milestone & date
    Launch
  🚧 Risks
    Dependencies
    Unknowns
`,
  },
  {
    id: 'software-architecture',
    name: 'System Map',
    description: 'Client, API, data, services, delivery and security for an app, with how they talk',
    icon: '🧱',
    category: 'Work',
    layout: 'mindmap',
    outline: `
🧱 System: (app)
  🖥️ Client
    Screens
    State
    Offline & sync
  🔌 API
    Endpoints
    Auth
    Rate limits
  🗄️ Data
    Entities
    Storage
    Backups
    Migrations
  ⚙️ Services
    Background jobs
    Notifications
    Third-party integrations
  🚢 Delivery
    Environments
    CI & tests
    Releases
    Monitoring
  🔐 Security
    Secrets
    Permissions
    Threats to plan for
  📝 Decisions
    Decision log
    Trade-offs accepted
    Tech debt
`,
    links: [
      ['🖥️ Client', '🔌 API', 'calls'],
      ['🔌 API', '🗄️ Data', 'reads & writes'],
      ['⚙️ Services', '🗄️ Data'],
      ['Auth', 'Permissions'],
    ],
  },
  {
    id: 'feature-breakdown',
    name: 'Feature Breakdown',
    description: 'From the user need through stories, design and build to a ship checklist',
    icon: '🧮',
    category: 'Work',
    layout: 'mindmap',
    outline: `
🧮 Feature: (name)
  👤 User & need
    Who
    Job to be done
    Current workaround
  📖 Stories
    As a… I want… so that…
    Edge cases
    Out of scope
  🎨 Design
    Flow
    Screens
    Empty & error states
  🛠️ Build
    Data changes
    Front end
    Back end
    Tests
  ✅ Ready to ship [ ]
    Acceptance criteria met
    Tested on phone & desktop
    Release note written
    Feedback channel ready
  📊 Success
    Metric
    Target
    When to check
`,
  },
  {
    id: 'career-map',
    name: 'Career Map',
    description: 'Where you are, where you are heading, the skills and proof to get there',
    icon: '🧗',
    category: 'Work',
    layout: 'mindmap',
    outline: `
🧗 Career
  📍 Now
    Role
    Strengths
    What energises me
    What drains me
  🔭 Direction
    In 1 year
    In 3 years
    Roles I am curious about
  🧰 Skills
    Have
    Building
    Missing
  🏆 Proof
    Projects shipped
    Results with numbers
    Portfolio / CV
  🤝 Network
    Mentors
    Sponsors
    Communities
  ⏭️ Next moves
    This month
    This quarter
    Conversation to have
`,
    links: [['Missing', '⏭️ Next moves', 'close the gap']],
  },

  // ───────────── Learning ─────────────
  {
    id: 'school-organized',
    name: 'Semester Hub',
    description: 'Courses, assignments, schedule, goals and resources for the term',
    icon: '🎓',
    category: 'Learning',
    layout: 'mindmap',
    outline: `
🎓 Semester
  📚 Courses
    Course 1
      Syllabus
      Notes
      Assignments
    Course 2
    Course 3
    Course 4
  📝 Assignments
    Due this week
    Due this month
    Group projects
    Submitted
  📅 Schedule
    Class timetable
    Study blocks
    Office hours
    Exam dates
  🎯 Goals
    Grade targets
    Skills to build
    Clubs & extras
  📖 Resources
    Textbooks
    Library & databases
    Study group
    Tutoring
`,
  },
  {
    id: 'exam-prep',
    name: 'Exam Prep',
    description: 'Topics sorted by confidence, a study plan, weak spots and an exam-day checklist',
    icon: '🧪',
    category: 'Learning',
    layout: 'mindmap',
    outline: `
🧪 Exam prep
  📅 The exam
    Date & time
    Format
    Weighting
    Allowed materials
  📚 Topics
    Topic 1
      Know it
      Shaky
    Topic 2
    Topic 3
    Topic 4
  🧠 Methods
    Active recall
    Spaced repetition
    Past papers
    Teach it aloud
  🗓️ Plan
    Weeks out: cover everything once
    Final week: past papers
    Day before: light review & sleep
  ⚠️ Weak spots
    Mistakes I repeat
    Questions to ask
  ✅ Exam day [ ]
    ID & stationery
    Water & snack
    Arrive early
    Read every question first
`,
    links: [['Shaky', '⚠️ Weak spots'], ['Past papers', 'Mistakes I repeat', 'reveal']],
  },
  {
    id: 'learning-roadmap',
    name: 'Learning Roadmap',
    description: 'Pick up a skill: the target, foundations, practice and stages of progress',
    icon: '🗺️',
    category: 'Learning',
    layout: 'tree',
    outline: `
🗺️ Learn: (skill)
  🎯 Why & target
    What I want to be able to do
    Deadline
    How I will know I am there
  🧱 Foundations
    Core concept 1
    Core concept 2
    Core concept 3
  🛠️ Practice
    Daily drill
    Small project
    Bigger project
    Get feedback
  📚 Resources
    One main course or book
    Reference docs
    People to learn from
  🧗 Stages
    Beginner: follow along
    Intermediate: build alone
    Advanced: teach or ship it
  🔁 Review
    Weekly recap
    Flashcards
    What is still fuzzy
`,
  },
  {
    id: 'book-notes',
    name: 'Book Notes',
    description: 'Big ideas, chapter notes, quotes, your own take and what you will do about it',
    icon: '📖',
    category: 'Learning',
    layout: 'mindmap',
    outline: `
📖 Book: (title)
  ℹ️ About
    Author
    Why I picked it up
    One-sentence summary
  💡 Big ideas
    Idea 1
    Idea 2
    Idea 3
  🧱 Chapter notes
    Part one
    Part two
    Part three
  💬 Quotes
    Quote worth keeping
    Passage to reread
  🤔 My take
    What I agree with
    What I doubt
    What it changed for me
  🎯 Actions
    Try this week
    Habit to build
    Who to recommend it to
  🔗 Connects to
    Other books
    My notes
    Current projects
`,
    links: [['💡 Big ideas', '🎯 Actions', 'turn into']],
  },
  {
    id: 'research-map',
    name: 'Research Map',
    description: 'Question, literature, method, evidence and the argument you are building',
    icon: '🔬',
    category: 'Learning',
    layout: 'mindmap',
    outline: `
🔬 Research question
  ❓ Question
    Main question
    Sub-questions
    Scope & limits
    Why it matters
  📚 Literature
    Key papers
    Competing views
    Gaps nobody covered
    Reading queue
  🧪 Method
    Approach
    Data needed
    Tools
    Risks to validity
  📊 Evidence
    Findings so far
    Supporting
    Contradicting
    Still unclear
  🧠 Argument
    Claim
    Reasons
    Counter-arguments
    Limits
  ✍️ Write-up
    Outline
    Figures
    Draft
    Review & citations
`,
    links: [
      ['Gaps nobody covered', 'Main question', 'sharpens'],
      ['Findings so far', 'Claim', 'supports'],
      ['Contradicting', 'Counter-arguments'],
    ],
  },

  // ───────────── Thinking ─────────────
  {
    id: 'mind-map-starter',
    name: 'Mind Map Starter',
    description: 'A clean centre with four ideas to rename and grow',
    icon: '💡',
    category: 'Thinking',
    layout: 'mindmap',
    outline: `
💡 Central topic
  Main idea 1
    Detail
    Example
    Question
  Main idea 2
    Detail
    Example
    Question
  Main idea 3
    Detail
    Example
    Question
  Main idea 4
    Detail
    Example
    Question
`,
  },
  {
    id: 'decision-tree',
    name: 'Decision Map',
    description: 'What matters, each option with its costs, a gut check and the call you make',
    icon: '⚖️',
    category: 'Thinking',
    layout: 'mindmap',
    outline: `
⚖️ Decision: (what)
  🎯 What matters
    Must-haves
    Nice-to-haves
    Deadline to decide
  🅰️ Option A
    Pros
    Cons
    Cost
    Worst case
  🅱️ Option B
    Pros
    Cons
    Cost
    Worst case
  ⏸️ Do nothing
    Pros
    Cons
  🔮 Gut check
    In 10 days, 10 months, 10 years
    What would I tell a friend
    Can it be undone
  ✅ Decision
    Choice
    Why
    First step
    When to review
`,
  },
  {
    id: 'root-cause',
    name: 'Root Cause',
    description: 'Five whys down one branch, the usual suspects on the others, then the fix',
    icon: '🐟',
    category: 'Thinking',
    layout: 'tree',
    outline: `
🐟 Problem: (state it)
  🔎 The problem
    What happened
    When & where
    Impact
  ❓ Five whys
    Why did it happen?
      Why was that?
        And why that?
          And why that?
            Root cause
  🧑 People
    Skills
    Handoffs
  ⚙️ Process
    Missing step
    Unclear owner
  🧰 Tools
    Broken
    Missing
  🌦️ Environment
    Time pressure
    Outside changes
  🛠️ Fix
    Quick patch
    Real fix
    How to prevent it
`,
    links: [['Root cause', 'Real fix', 'addresses']],
  },
  {
    id: 'first-principles',
    name: 'First Principles',
    description: 'Strip a problem to what is actually true and rebuild from there',
    icon: '🧬',
    category: 'Thinking',
    layout: 'mindmap',
    outline: `
🧬 First principles: (question)
  🎯 The goal
    What am I really trying to do
    What would great look like
  📦 Assumptions
    What everyone believes
    What I believe
    Which are just habits
  🔬 Actually true
    Facts
    Real constraints
    Imagined constraints
  🧩 Rebuild
    Simplest thing that works
    New options
    What I can remove
  🧪 Test
    Cheapest experiment
    What would prove me wrong
`,
  },
  {
    id: 'scamper',
    name: 'SCAMPER Brainstorm',
    description: 'Seven prompts for pushing an idea somewhere new',
    icon: '🌪️',
    category: 'Thinking',
    layout: 'radial',
    outline: `
🌪️ Brainstorm: (challenge)
  Substitute
    What can I swap
    Who else could do it
  Combine
    Merge with what
    Bundle
  Adapt
    What else is like this
    Borrow from where
  Modify
    Bigger
    Smaller
    Different shape
  Put to another use
    New audience
    New context
  Eliminate
    Remove a step
    What is unnecessary
  Reverse
    Flip the order
    Do the opposite
  ⭐ Best ideas
    Try first
    Park for later
`,
  },

  // ───────────── Creative ─────────────
  {
    id: 'youtube-content',
    name: 'YouTube Channel',
    description: 'Channel promise, idea backlog, production pipeline, analytics and growth',
    icon: '🎬',
    category: 'Creative',
    layout: 'mindmap',
    outline: `
🎬 YouTube Channel
  🧭 Channel
    Who it is for
    Promise of the channel
    Content pillars
  💡 Ideas
    Backlog
    Viewer requests
    Trends to ride
    Series
  🎥 In production
    Scripting
    Filming
    Editing
    Thumbnail & title
  📤 Publishing
    Final check
    Description & chapters
    Schedule
    Promote
  📊 Analytics
    Click-through rate
    Retention
    Top videos
    What to repeat
  📈 Growth
    Subscriber goal
    Collaborations
    Community posts
    Revenue
`,
    links: [['What to repeat', 'Backlog', 'feeds'], ['Content pillars', 'Series']],
  },
  {
    id: 'video-plan',
    name: 'Video Plan',
    description: 'One video from packaging and hook through script, shoot, edit and publish',
    icon: '🎞️',
    category: 'Creative',
    layout: 'mindmap',
    outline: `
🎞️ Video: (working title)
  🎯 Packaging
    Title options
    Thumbnail concept
    Why would someone click
  🪝 Hook
    Opening line
    Promise
    Proof it is worth staying
  📜 Script
    Intro
    Point 1
    Point 2
    Point 3
    Payoff
    Call to action
  🎬 Shoot [ ]
    A-roll
    B-roll list
    Screen recordings
    Audio check
  ✂️ Edit [ ]
    Rough cut
    Pacing & cuts
    Music & sound
    Captions
  📤 Publish [ ]
    Description & chapters
    End screen & cards
    Pinned comment
    Share
  📊 After
    First 48 hours
    Where viewers dropped
    Lesson for the next video
`,
    links: [['Promise', 'Payoff', 'delivers'], ['Title options', 'Opening line', 'match']],
  },
  {
    id: 'content-plan',
    name: 'Content Plan',
    description: 'Pillars, audience, a month of slots and how each piece gets reused',
    icon: '🗞️',
    category: 'Creative',
    layout: 'mindmap',
    outline: `
🗞️ Content plan
  🧱 Pillars
    Teach
    Show the work
    Stories
    Opinions
  👥 Audience
    Who
    Their questions
    Where they hang out
  📅 This month
    Week 1
    Week 2
    Week 3
    Week 4
  ♻️ Repurpose
    Long piece
    Short clips
    Posts
    Newsletter
  📊 Review
    Best performer
    Worst performer
    Do more of
`,
  },
  {
    id: 'story-plot',
    name: 'Story Plot',
    description: 'Characters, world, three acts and the threads that tie them together',
    icon: '📜',
    category: 'Creative',
    layout: 'mindmap',
    outline: `
📜 Story: (title)
  🎭 Characters
    Protagonist
      Want
      Need
      Flaw
    Antagonist
    Allies
  🌍 World
    Setting
    Rules
    Mood
  1️⃣ Act one
    Ordinary world
    Inciting incident
    Point of no return
  2️⃣ Act two
    Rising trouble
    Midpoint turn
    All is lost
  3️⃣ Act three
    Climax
    Resolution
    Final image
  🧵 Threads
    Theme
    Subplots
    Setups & payoffs
`,
    links: [['Flaw', 'All is lost', 'causes'], ['Need', 'Resolution', 'met in']],
  },
  {
    id: 'game-design',
    name: 'Game Design',
    description: 'Concept, core loop, mechanics, world, look and a production path',
    icon: '🎮',
    category: 'Creative',
    layout: 'mindmap',
    outline: `
🎮 Game: (title)
  💡 Concept
    One-line pitch
    Player fantasy
    Similar games
  🔁 Core loop
    Action
    Reward
    Progression
  🕹️ Mechanics
    Movement
    Interaction
    Economy
    Fail states
  🌍 World
    Setting
    Characters
    Story beats
  🎨 Look & sound
    Art style
    Interface
    Music & effects
  🗺️ Content
    Levels
    Enemies & puzzles
    Items
  🛠️ Production
    Prototype
    Vertical slice
    Milestones
    Playtests
`,
    links: [['Player fantasy', '🔁 Core loop', 'delivered by'], ['Playtests', '🕹️ Mechanics', 'tune']],
  },
  {
    id: 'side-project',
    name: 'Side Project',
    description: 'Idea, smallest version, build, share and an honest time budget',
    icon: '🛠️',
    category: 'Creative',
    layout: 'mindmap',
    outline: `
🛠️ Side project: (name)
  💡 Idea
    Problem
    Who has it
    Why me
  🧪 Smallest version
    One core feature
    What to leave out
    Ship date
  🔨 Build
    Stack
    Tasks now
    Tasks next
    Bugs
  📣 Share
    Where the users are
    Launch post
    Feedback collected
  ⏱️ Time
    Hours per week
    Fixed slot
    Stop / continue checkpoint
  📓 Log
    What I learned
    Decisions
`,
  },
  {
    id: 'idea-check',
    name: 'Idea Check',
    description: 'Test an idea before building it: problem, market, money and cheap experiments',
    icon: '🧭',
    category: 'Creative',
    layout: 'mindmap',
    outline: `
🧭 Idea check: (idea)
  😖 Problem
    Who has it
    How often
    How they solve it today
  💡 Solution
    Core promise
    Smallest version
    Why now
  🧑‍🤝‍🧑 Market
    First 100 users
    Alternatives
    Where to reach them
  💵 Money
    Who pays
    Price to test
    Costs
  🔬 Tests
    Five conversations
    Landing page
    Pre-orders
  🚦 Verdict
    Go
    Change
    Drop
`,
    links: [['🔬 Tests', '🚦 Verdict', 'decide']],
  },
]
