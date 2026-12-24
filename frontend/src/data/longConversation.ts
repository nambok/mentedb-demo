// One long conversation between a person and an agent, made up from start to end:
// twelve sessions over six weeks in which they build a temperature alarm for the
// cellars of a cheese co-op. The page shows it, the API sends it to the model, and
// scripts/loadLongConversation.ts in lambda/demo stores it in MenteDB.

export interface Exchange {
  user: string
  agent: string
}

export interface StorySession {
  id: string
  /** The day it takes place in the story. */
  date: string
  title: string
  exchanges: Exchange[]
}

export const PERSON = 'Ines'

export const SESSIONS: StorySession[] = [
  {
    id: 'rindwatch-01',
    date: '2026-09-07',
    title: 'Why the cellars need watching',
    exchanges: [
      {
        user: `Hi. I'm Ines, I run the ageing cellars of a small cheese co-op. I want to build a system that watches the temperature in our three cellars and wakes somebody up when a chiller dies. We lost 214 wheels in August because nobody noticed for a whole weekend. Where do we start?`,
        agent: `Start with what the loss tells us, because it sets every number that follows. 214 wheels in one weekend means the system has one job above all others: reach a person who can act, at night, on a weekend, while the cheese can still be saved. Charts and history are useful, but they come second.

So I would work backwards in this order:

1. **How long do we have?** From the moment a chiller stops, how many hours until the cheese is damaged? This tells us how fast an alert must be.
2. **Who can act, and what do they do?** An alert at 3 in the morning only helps if the person knows whether to move wheels, reset a breaker or call a technician.
3. **What do we measure?** Air temperature for certain. Humidity probably, since it matters for the rind.
4. **How does the reading get out of the cellar?** Thick walls are usually the hard part of a project like this, more than the sensors or the code.
5. **What if the watcher itself fails?** A silent system looks the same as a healthy one. It needs a sign of life that somebody else checks.

To make a first plan I need a few facts from you: what happened that weekend from start to finish, how large each cellar is, how many wheels are in each, what a wheel weighs and sells for, and what you may spend. With the weight and the price we can put a figure on the August loss, and that figure will settle most arguments about the budget.

One suggestion before we go on. Let us give the project a short name, so that notes, folders and messages all say the same thing. If you have no favourite, "Rindwatch" would do.`,
      },
      {
        user: `Rindwatch is good, keep it. What happened: on Friday 14 August in the evening the contactor of the compressor in cellar 2 burnt out. Nobody was there on the weekend. Marek found it on Monday the 17th at 6:40, the air was at 19.4 degrees. A wheel is 4.2 kg and we sell at 19 euros a kilo. Before you answer: please always give me the number first and the reasoning after it. And metric only.`,
        agent: `**About 17,077 euros of cheese was lost.** That is 214 wheels at 4.2 kg, which makes 898.8 kg, at 19 euros a kilo. The new part itself would have cost perhaps 40 euros, so nearly all of the damage came from the delay and very little from the fault.

**About 1.1 degrees per hour** is my first guess for how fast cellar 2 warms up at the start. I get there like this: cellar 2 is normally at 12 degrees, a failed chiller leaves only the walls and the wheels to hold the cold, and the air climbs quickly at first and then slows as it nears the temperature outside. If it ended at 19.4 after roughly 58 hours, it must have come close to its ceiling long before Monday. A measurement will replace this guess. When we have the first sensor in place we can switch the chiller off for one hour on purpose and read the slope.

**What it means for the design:**

| Hours after the failure | Air in cellar 2, estimate | What can still be done |
| --- | --- | --- |
| 1 | 13.1 | Reset, swap the contactor, nothing lost |
| 3 | 15 | Open the night vents, call the technician |
| 8 | 17 to 18 | Move the youngest wheels first |
| 58 | 19.4 | What happened in August |

So an alert within the first two hours would have saved everything, and one within eight hours would have saved most of it. We do not need a system that reacts in seconds. We need one that never stays silent for a night.

I have noted both of your wishes: the number first with the reasoning behind it, and metric units throughout. The name is Rindwatch from here on.`,
      },
      {
        user: `Good. The cellars: cellar 1 is for young wheels, 40 square metres, about 620 wheels. Cellar 2 is the main one, 90 square metres, about 1,450 wheels. Cellar 3 is the old stone vault, 35 metres down a corridor, about 480 wheels, the oldest and most expensive ones. Cellars 1 and 2 are kept at 12 degrees, cellar 3 at 10. What is at risk in each of them?`,
        agent: `**About 203,500 euros in total, at the normal price.** Per cellar:

| Cellar | Wheels | Weight | Value at 19 euros a kilo | Kept at |
| --- | --- | --- | --- | --- |
| 1, young wheels | 620 | 2,604 kg | 49,476 euros | 12 degrees |
| 2, main | 1,450 | 6,090 kg | 115,710 euros | 12 degrees |
| 3, stone vault | 480 | 2,016 kg | 38,304 euros or more | 10 degrees |

Cellar 3 is certainly worth more than the table says, because the old wheels sell at a higher price. If you give me that price later I will correct the row.

Three things follow from this:

- **Cellar 2 comes first.** It holds more than half of the value and it is the one that failed. If parts arrive late or something does not work, cellar 2 gets the working set.
- **Cellar 3 will be the hardest to reach.** A stone vault at the end of a 35 metre corridor is close to the worst case for radio. I would test the connection there before buying parts in quantity.
- **Cellar 3 needs its own limits.** Its normal temperature is 2 degrees lower, so one shared alert limit would leave it unprotected for longer. If we write every limit as a distance from the normal temperature, the same rule works in all three rooms.

I would put two sensors in each cellar. One hangs near the air outlet of the chiller and shows quickly that the cold air has stopped. The other hangs in the far corner among the wheels and shows what the cheese really feels. When the two drift apart, that is often the first sign that a fan is getting weak, long before the room warms up. A seventh sensor outside the building tells us how hard the chillers have to work on a hot day.`,
      },
      {
        user: `Two per cellar plus one outside, agreed. The budget: the board gave me 1,800 euros for all the hardware, and the monthly cost has to stay under 15 euros. There is a board meeting on Thursday 22 October and I have to show it working there. Is that realistic?`,
        agent: `**Yes: my estimate is 600 to 900 euros for hardware, which is half of the budget, and the time is enough if the radio works by the end of September.**

Hardware, first rough split:

| Item | Estimate |
| --- | --- |
| 7 sensor nodes and one spare | 250 to 350 euros |
| Receiver and something to run the software | 0 to 200 euros |
| Sending text messages: a mobile stick | 50 euros |
| Backup power for a power cut | 90 euros |
| Reference thermometer, small parts, things we break | 150 to 200 euros |

I would keep at least 500 euros untouched until the end. The parts we have not thought of yet are always the ones that turn up in the last two weeks.

Monthly cost, with a limit of 15 euros: a prepaid card for text messages is about 5 euros, and a small rented server would be about 6. That leaves 4 euros of air. Anything with a monthly fee per sensor is ruled out from the start.

The calendar, counting back from 22 October, which leaves six and a half weeks:

- **Week 1 and 2, until 20 September:** choose and order sensors, decide how the data is stored, one node running on your desk.
- **Week 3, until 27 September:** radio test in all three cellars. This is the real risk. If it fails here we still have time for another way.
- **Week 4 and 5, until 11 October:** all nodes in place, alert rules running, and living with it: false alarms, flat batteries, wrong clocks.
- **Week 6, until 18 October:** the display, the report for the board, one real failure drill.
- **The last days:** nothing new. Only watching it run.

The rule I would hold on to is that the system must run without changes for the last few days before the meeting. A demo of something that was altered the evening before is how good projects look bad.`,
      },
      {
        user: `Then let's do it like that. Two more things so you know how I work: I write Python reasonably well but I have never soldered much, Marek does that. And please don't end your answers with a list of questions, just decide something sensible and tell me what you assumed. Write down what we have so far.`,
        agent: `**Rindwatch, state on 7 September**

**Why:** on Friday 14 August the compressor contactor in cellar 2 burnt out. It was found on Monday 17 August at 6:40 with the air at 19.4 degrees. 214 wheels were lost, 898.8 kg, about 17,077 euros.

**What:** seven sensor nodes, two in each of the three cellars and one outside. One in each cellar near the air outlet, one in the far corner among the wheels. If a cellar gets too warm, somebody is woken by a text message.

**Rooms:**
- Cellar 1, young wheels, 40 square metres, about 620 wheels, kept at 12 degrees
- Cellar 2, main, 90 square metres, about 1,450 wheels, kept at 12 degrees, first priority
- Cellar 3, stone vault, 35 metres down the corridor, about 480 wheels, kept at 10 degrees, hardest for radio

**Limits:** 1,800 euros for hardware, under 15 euros a month to run. It has to be shown working at the board meeting on Thursday 22 October.

**People:** Ines leads and writes the Python. Marek does the soldering and the electrical side.

**How we work:** the number first, then the reasoning. Metric only. No closing lists of questions: I decide something sensible and say what I assumed.

**What I assumed today,** and will change if you tell me otherwise:
- The warming speed of cellar 2 is about 1.1 degrees per hour at the start. We will measure it.
- Humidity is recorded, but at first it does not wake anybody. Nobody can fix humidity at 3 in the morning.
- Readings are kept for at least two years, so that one summer can be compared with the next.
- The code is in Python, both on the receiving side and, if the board allows it, on the nodes too, because you will have to maintain it when I am not in the conversation.

**Next step:** choose the sensor and the board for the nodes, with prices, so that the order can go out this week. I will bring one recommendation with one alternative, not a catalogue.`,
      },
    ],
  },
  {
    id: 'rindwatch-02',
    date: '2026-09-09',
    title: 'Choosing the sensors',
    exchanges: [
      {
        user: `Back again. Which sensor and which board do we order? I looked a bit and there are hundreds.`,
        agent: `**Order eight SHT45 sensors and eight ESP32 boards: about 21 euros per node.** Seven are for use and one is a spare.

Why this sensor: in a cellar the air stands at 88 to 95 percent humidity all year. Most cheap sensors are specified for the middle of the range and drift badly near the top. The SHT45 is rated to plus or minus 0.1 degrees and about 1 percent humidity, it has a small built-in heater that drives off condensation, and it is available with a white filter membrane that keeps spores and salt off the chip. For a room full of mould that is by design, the membrane is not a luxury.

The alternative is the DS18B20 in a steel sleeve, about 3 euros. It is nearly indestructible and accurate to half a degree, but it measures temperature only. I would choose it if you had said that humidity does not interest you.

Why the ESP32 board: it runs MicroPython, so you can read and change the code yourself. It sleeps on very little current between readings. And it has Wi-Fi on board, so for a first test we need no further radio parts at all.

| Per node | Price |
| --- | --- |
| SHT45 with membrane, on a small carrier board | 11.80 euros |
| ESP32 board with battery connector | 9.50 euros |
| Box, sealed, with a cable gland | 6.20 euros |
| Two 18650 cells | 9.00 euros |
| **Together** | **36.50 euros** |

Eight nodes make 292 euros. That sits in the middle of my estimate from Monday.

Two things to watch when ordering. The sensor must sit outside the box on a short cable, otherwise it measures the warmth of the electronics and not the cellar. And the cells should come from a proper shop and carry a protection circuit, because Marek will be handling them on a ladder.`,
      },
      {
        user: `292 is fine, I'll order those today. Batteries though: why not plug them in? There are sockets in cellars 1 and 2.`,
        agent: `**Batteries, for all seven, because the sockets hang on the same circuit that fails.** In August the contactor burnt out and the power stayed on, but the more common case is a tripped breaker. Then a plugged sensor goes dark at the exact moment it is needed. It would still be noticed, since silence is also an alarm, but we would not know whether the room is warming up or only the sensor is off.

There are three more reasons, smaller ones:

- **Water.** The cellars are washed down. Every cable into a wet room is a job for an electrician, with a protected socket and a form to sign. A sealed box on a hook needs none of that.
- **Place.** The good spots for measuring are the air outlet and the far corner, and the sockets are beside the door. Air beside the door tells us mostly about the door.
- **Cellar 3 has no socket,** so we would need the battery version there in any case, and two kinds of node means two kinds of trouble.

What batteries cost us is attention: somebody has to change them. I want that to be once a year, all of them on the same day, together with another yearly job. Whether we reach a year depends on two numbers, how often a node wakes up and how long it stays awake each time. Reading the sensor takes a hundredth of a second, so it is the radio that decides. Wi-Fi needs several seconds to join the network, and that is the expensive part. I will do that calculation properly when we have measured one node, rather than trust a data sheet.

Each node also sends its battery voltage with every reading. So a weak battery is visible weeks ahead, and nobody has to guess. I assume a warning at 3.4 volts per cell, which leaves roughly the last tenth of the charge as a reserve.`,
      },
      {
        user: `OK, batteries. How often should it measure?`,
        agent: `**Once a minute for now.** With cellar 2 warming at about 1.1 degrees per hour, one minute is far quicker than the room can change. The reason for starting fast is a different one: in the first weeks we are learning how the rooms behave, and it is easy to throw readings away later and impossible to invent them afterwards.

What we want to see in those weeks:

- **The defrost cycle.** Every chiller stops from time to time to melt the ice on its coil. The air at the outlet then rises by a few degrees for ten or twenty minutes. If we do not know this pattern, it will wake you up as an alarm.
- **The door.** When wheels are turned or washed, the door stands open. How far does the temperature rise, and how long does it take to come back?
- **The two sensors in one room against each other.** How large is the normal difference between outlet and corner? A change in that difference is the early sign of a weak fan.

The price of the fast rhythm is battery life and the number of rows we store:

| Interval | Readings per day, 8 nodes | Rows per year |
| --- | --- | --- |
| 1 minute | 11,520 | about 4.2 million |
| 5 minutes | 2,304 | about 841,000 |
| 15 minutes | 768 | about 280,000 |

None of these is a problem for storage. A year at one minute is still a file of a few hundred megabytes. So the decision will be made by the battery, and we can look at it again when there are real measurements. Please treat one minute as the setting for the test phase and not as a promise.

I would make the interval a value in the configuration of each node and not a constant buried in the code, so that a later change is one line and one restart per node.`,
      },
      {
        user: `Fine. Can you write the node code for the first test? One node, on my desk, over the office Wi-Fi.`,
        agent: `**About 45 lines, below.** It wakes up, reads, sends one message and goes back to sleep. Everything you may want to change is in \`config.py\`.

\`\`\`python
# config.py
NODE_ID = 1
WIFI_NAME = "office"
WIFI_PASSWORD = "put it here, not in the repository"
BROKER = "192.168.1.20"
INTERVAL_S = 60
\`\`\`

\`\`\`python
# main.py
import json, machine, network, time
from umqtt.simple import MQTTClient
import config

SHT45 = 0x44
MEASURE_PRECISE = b"\\xfd"

def read_sensor(i2c):
    i2c.writeto(SHT45, MEASURE_PRECISE)
    time.sleep_ms(10)
    raw = i2c.readfrom(SHT45, 6)
    t = -45 + 175 * (raw[0] << 8 | raw[1]) / 65535
    h = -6 + 125 * (raw[3] << 8 | raw[4]) / 65535
    return round(t, 2), round(min(max(h, 0), 100), 1)

def battery_volts():
    pin = machine.ADC(machine.Pin(35), atten=machine.ADC.ATTN_11DB)
    return round(pin.read_uv() * 2 / 1_000_000, 2)

def join_wifi(limit_ms=8000):
    wlan = network.WLAN(network.STA_IF)
    wlan.active(True)
    wlan.connect(config.WIFI_NAME, config.WIFI_PASSWORD)
    start = time.ticks_ms()
    while not wlan.isconnected():
        if time.ticks_diff(time.ticks_ms(), start) > limit_ms:
            return False
        time.sleep_ms(50)
    return True

i2c = machine.I2C(0, sda=machine.Pin(21), scl=machine.Pin(22))
temperature, humidity = read_sensor(i2c)
if join_wifi():
    client = MQTTClient(f"node{config.NODE_ID}", config.BROKER)
    client.connect()
    client.publish(
        f"rindwatch/{config.NODE_ID}",
        json.dumps({"t": temperature, "h": humidity, "v": battery_volts()}),
    )
    client.disconnect()
machine.deepsleep(config.INTERVAL_S * 1000)
\`\`\`

Two remarks. The checksum bytes of the sensor, \`raw[2]\` and \`raw[5]\`, are ignored for now. That is acceptable on a desk and not in a cellar, so I will add the check before the nodes go down. And if Wi-Fi is not reachable, the reading is lost: the node goes back to sleep and tries again a minute later. For the test this is what we want, because the gaps show us how good the connection is.

To listen on your computer: \`mosquitto_sub -h 192.168.1.20 -t 'rindwatch/#' -v\`.`,
      },
      {
        user: `It works, I see readings on my desk! 22.8 degrees and 47 percent. What should I look at next?`,
        agent: `**Look at three numbers this evening: the gap between messages, the temperature when you breathe on it, and the battery voltage after two hours.**

1. **The gap.** It should be 60 seconds plus the time awake. If you see 66 or 67 seconds, the node needs 6 to 7 seconds to join the network, and that is the number that will decide the battery question. Write it down for ten messages in a row and give me the average.

2. **The breath.** Breathe on the sensor once. The temperature should rise by one or two degrees and the humidity should jump above 80 percent, and both should be back to normal within about two minutes. If it takes ten minutes, the sensor sits too close to the board or inside too much plastic.

3. **The voltage.** Note it now and again in two hours. In that time it should not move by more than a few hundredths of a volt. If it falls quickly, the board does not really go to sleep. The usual reason is the small power light: on many boards it burns all day and night, and Marek can cut it off with a knife or unsolder it.

After that I would leave the node alone on your desk until Monday. A few quiet days on the desk find most of the silly faults: a loose cable, a wrong pin, a memory that fills up. In the cellar the same faults cost a walk each time.

In the meantime we can use the time for the other half of the system. The messages now arrive and vanish, because nothing stores them. So the next piece of work is the receiving side: where it runs, how the data is stored, and how we notice that a node has gone quiet. I suggest we do that on Monday. I will prepare a small table layout, and I assume you want plain SQL and no heavy database, since nobody at the co-op should have to look after a database server.`,
      },
    ],
  },
  {
    id: 'rindwatch-03',
    date: '2026-09-14',
    title: 'Where the data lives',
    exchanges: [
      {
        user: `The desk node ran the whole weekend. The gap between messages is 66 seconds on average, so 6 seconds awake. Now the storage part. What do you propose?`,
        agent: `**One SQLite file, two tables, and a small Python service of about 60 lines.** At 11,520 rows per day SQLite is not even warm, and a backup is the copy of a single file.

\`\`\`sql
CREATE TABLE node (
  id        INTEGER PRIMARY KEY,
  cellar    INTEGER,            -- 1, 2, 3, or NULL for outside
  place     TEXT NOT NULL,      -- 'outlet', 'corner', 'outside'
  target_c  REAL,               -- 12, 12, 10
  added_on  TEXT NOT NULL
);

CREATE TABLE reading (
  node_id   INTEGER NOT NULL REFERENCES node(id),
  at        INTEGER NOT NULL,   -- seconds since 1970, UTC
  temp_c    REAL NOT NULL,
  humidity  REAL NOT NULL,
  battery_v REAL,
  PRIMARY KEY (node_id, at)
) WITHOUT ROWID;
\`\`\`

The reasons for the details:

- **\`at\` is in UTC, as a number.** On 25 October the clocks go back and the hour from 2 to 3 happens twice. With local time in the table we would have two readings with the same time and an alarm rule that counts backwards. Local time is for the display only.
- **The primary key is node and time together,** and \`WITHOUT ROWID\` stores the table in this order. The question we ask most often is "the last hour of node 4", and it then reads a few neighbouring pages.
- **\`target_c\` is a column of the node.** The alert limit is calculated as a distance from it, so cellar 3 with its 10 degrees needs no special case in the code.
- **No table for alerts yet.** We will add it when we know the rules.

Your 6 seconds awake are valuable, by the way. They mean that Wi-Fi at one reading per minute keeps the radio on for almost a tenth of the day. I do not expect a year from the battery that way. But I do not want to calculate before we have the real current, and Marek can measure that with a multimeter in the battery line.`,
      },
      {
        user: `SQLite, good, I know it. Where does this run? There is an old mini computer in the office, or we rent a small server somewhere.`,
        agent: `**Rent the small server, about 6 euros a month.** Together with 5 euros for text messages that is 11 of the 15 euros you may spend.

What speaks for it: the server does not depend on the electricity, the network or the dust of your building. If the co-op loses power, the server notices that no messages arrive, and it can still raise the alarm. A computer in the same building goes down together with what it is supposed to watch.

What speaks for the mini computer in the office: it costs nothing, it needs no internet line to receive the readings, and you can touch it when something is wrong.

I weigh the first point more heavily, so my recommendation is the server. There is one weakness I want to say out loud. All readings then travel over your internet line, and when that line is down the server sees nothing at all. It cannot tell a dead line from a dead building. For an alarm this is acceptable, since silence is treated as an alarm anyway, but it would mean a text message in the night for every hiccup of the line. If the line turns out to be unreliable we will have to think again.

How I would set it up:

- the smallest machine with Debian, in a data centre in Europe
- the message broker accepts only encrypted connections, with one name and password for each node
- the service runs under its own user, started by systemd, restarted if it falls over
- every night the SQLite file is copied to the mini computer in the office, so that the old machine still has a job

The nightly copy uses SQLite's own \`.backup\` command. Copying the file while the service writes to it would sooner or later produce a broken copy, and we would find out on the day we need it.`,
      },
      {
        user: `OK, the rented server. Please write the service.`,
        agent: `**62 lines including the check for silent nodes.** It takes a message, checks it, stores it, and once a minute looks for nodes that have not been heard.

\`\`\`python
# rindwatch.py
import json, logging, sqlite3, time
import paho.mqtt.client as mqtt

DB = "/var/lib/rindwatch/rindwatch.db"
SILENT_AFTER_S = 15 * 60

log = logging.getLogger("rindwatch")
logging.basicConfig(level=logging.INFO)

db = sqlite3.connect(DB, check_same_thread=False, isolation_level=None)
db.execute("PRAGMA journal_mode = WAL")
db.execute("PRAGMA foreign_keys = ON")

def plausible(t, h):
    return -30 <= t <= 60 and 0 <= h <= 100

def on_message(client, userdata, msg):
    try:
        node = int(msg.topic.rsplit("/", 1)[1])
        data = json.loads(msg.payload)
        t, h = float(data["t"]), float(data["h"])
    except (ValueError, KeyError, IndexError) as err:
        log.warning("unreadable message on %s: %s", msg.topic, err)
        return
    if not plausible(t, h):
        log.warning("node %s sent %s degrees, %s percent", node, t, h)
        return
    try:
        db.execute(
            "INSERT INTO reading VALUES (?, ?, ?, ?, ?)",
            (node, int(time.time()), t, h, data.get("v")),
        )
    except sqlite3.IntegrityError as err:
        log.warning("node %s not stored: %s", node, err)

def silent_nodes(now):
    return db.execute(
        """SELECT n.id, n.cellar, n.place, MAX(r.at)
             FROM node n LEFT JOIN reading r ON r.node_id = n.id
            GROUP BY n.id
           HAVING MAX(r.at) IS NULL OR MAX(r.at) < ?""",
        (now - SILENT_AFTER_S,),
    ).fetchall()

client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
client.tls_set()
client.username_pw_set("service", open("/etc/rindwatch/broker").read().strip())
client.on_message = on_message
client.on_connect = lambda c, *rest: c.subscribe("rindwatch/#", qos=1)
client.connect("localhost", 8883)
client.loop_start()

while True:
    for node, cellar, place, last in silent_nodes(int(time.time())):
        log.warning("node %s (cellar %s, %s) silent since %s", node, cellar, place, last)
    time.sleep(60)
\`\`\`

A choice you may want to know about: the time is set when the message arrives, not by the node. The nodes have no reliable clock after deep sleep, and a delay of a few seconds does not matter for a cellar.

At the moment a silent node only writes a line to the log. The text message comes with the alert rules. I assumed 15 minutes, which is fifteen missed messages in a row at one per minute.`,
      },
      {
        user: `Running on the server. I had to add the nodes to the table first, otherwise nothing got stored, that took me half an hour to find. Can we make that easier?`,
        agent: `**Yes: one extra line in the log and one small command.** The half hour is my fault. An unknown node hit the foreign key rule, and the message in the log said "FOREIGN KEY constraint failed", which tells nobody what to do.

First, say it in plain words. Ask before the insert:

\`\`\`python
known = {row[0] for row in db.execute("SELECT id FROM node")}

# in on_message, after reading the node number
if node not in known:
    log.warning("message from unknown node %s, add it with: rindwatch-node add %s ...", node, node)
    return
\`\`\`

Second, a command, so that nobody has to write SQL by hand:

\`\`\`python
#!/usr/bin/env python3
# rindwatch-node: add 4 --cellar 2 --place corner --target 12
import argparse, datetime, sqlite3

p = argparse.ArgumentParser()
p.add_argument("action", choices=["add", "list"])
p.add_argument("id", type=int, nargs="?")
p.add_argument("--cellar", type=int)
p.add_argument("--place", choices=["outlet", "corner", "outside"])
p.add_argument("--target", type=float)
a = p.parse_args()

db = sqlite3.connect("/var/lib/rindwatch/rindwatch.db")
if a.action == "add":
    today = datetime.date.today().isoformat()
    db.execute("INSERT INTO node VALUES (?, ?, ?, ?, ?)", (a.id, a.cellar, a.place, a.target, today))
    db.commit()
for row in db.execute("SELECT id, cellar, place, target_c FROM node ORDER BY id"):
    print(*row)
\`\`\`

The numbering I would use, so that a number already tells you the place: nodes 1 and 2 in cellar 1, nodes 3 and 4 in cellar 2, nodes 5 and 6 in cellar 3, node 7 outside, node 8 is the spare. Odd numbers hang at the outlet and even numbers in the corner. Marek can write the number on the box with a paint pen, on the lid and on the bottom, since lids get swapped.

The set of known nodes is read once at the start, so the service has to be restarted after adding one. For eight nodes that is fine and I would not build more.`,
      },
      {
        user: `That is much better. One question about the two sensors per cellar: you said the difference between them shows a weak fan. Can the database tell me that by itself?`,
        agent: `**Yes, with one query, and I would warn at a difference of 1.5 degrees averaged over a whole day.** A single moment says nothing, because during defrosting the outlet jumps by several degrees while the corner hardly moves.

\`\`\`sql
WITH hourly AS (
  SELECT n.cellar, n.place, r.at / 3600 AS hour, AVG(r.temp_c) AS t
    FROM reading r JOIN node n ON n.id = r.node_id
   WHERE r.at >= :now - 86400 AND n.cellar IS NOT NULL
   GROUP BY n.cellar, n.place, hour
)
SELECT c.cellar,
       ROUND(AVG(c.t - o.t), 2) AS corner_minus_outlet,
       COUNT(*) AS hours_compared
  FROM hourly c
  JOIN hourly o ON o.cellar = c.cellar AND o.hour = c.hour AND o.place = 'outlet'
 WHERE c.place = 'corner'
 GROUP BY c.cellar;
\`\`\`

How to read it. The chiller blows cold air out at the front, and the fan has to push it into the last corner. As long as the fan is healthy, the corner is a little warmer than the outlet and the gap stays the same from day to day. When the bearing wears out or ice covers the coil, less air arrives at the back. The outlet stays cold or gets even colder, the corner warms up, and the gap grows over days. The room average may look perfectly normal the whole time.

The column \`hours_compared\` is there on purpose. If it says 24, both nodes were heard all day. If it says 9, one of them was silent for most of the day, and the gap is worth nothing.

What I do not know yet is how large the normal gap is. So 1.5 degrees is a placeholder. After two weeks with real values I would take the normal gap of each room and warn when it is exceeded by 0.7. Large rooms with full shelves will have a larger gap than the small one, so a single number for all three cellars will probably not survive.

This is not an alarm that wakes anybody. A weak fan is a matter for the next working day, and the right place for it is a weekly summary, not a phone at night. I put it on the list for later, once the nodes hang in the cellars.`,
      },
      {
        user: `The numbering is nice. Marek will solder the rest this week. What is the plan for the radio test on Thursday?`,
        agent: `**Three rooms, two spots each, 100 messages per spot: about two hours of walking.** The question is simple: how many of 100 messages arrive? I want at least 98 at every spot, with the door closed.

How to do it:

1. Set \`INTERVAL_S = 5\` on one node, for this test only.
2. Hang it where it will live later: at the outlet, then in the far corner. Do not hold it in your hand, because a body in front of the antenna changes the result.
3. Close the door. In August the door was closed too.
4. Wait for ten minutes, count the messages, write down the number and the signal strength.
5. Then the next spot.

A table for your clipboard:

| Spot | Sent | Arrived | Signal in dBm | Remark |
| --- | --- | --- | --- | --- |
| Cellar 1, outlet | 100 | | | |
| Cellar 1, corner | 100 | | | |
| Cellar 2, outlet | 100 | | | |
| Cellar 2, corner | 100 | | | |
| Cellar 3, outlet | 100 | | | |
| Cellar 3, corner | 100 | | | |

For Wi-Fi, anything better than minus 70 dBm is comfortable, minus 80 is the edge, and at minus 90 nothing useful remains.

**What I expect:** cellar 1 will work, cellar 2 will work at the outlet and perhaps struggle in the corner behind the shelves full of wheels, since cheese is mostly water and water swallows this kind of radio. Cellar 3 will fail without help. If only cellar 3 fails, we have the choice between an access point in the corridor and a different radio.

**What I would decide in advance,** so that we do not argue with the result: if two or more spots stay under 98, we stop trying to rescue Wi-Fi and change to a long range radio at 868 MHz. It costs about 20 euros more per node, and it saves battery as well. Put a note on the door on Thursday so that nobody walks through the test.`,
      },
    ],
  },
  {
    id: 'rindwatch-04',
    date: '2026-09-17',
    title: 'The radio test',
    exchanges: [
      {
        user: `Radio test done, Marek and I are frozen. Out of 100 each: cellar 1 outlet 100, corner 99. Cellar 2 outlet 97, corner 71. Cellar 3 outlet 0, corner 0. Signal in cellar 2 corner was minus 84. In cellar 3 the node did not even find the network.`,
        agent: `**Only two of six spots passed 98, both in cellar 1. Four failed, so by our own rule Wi-Fi is finished.**

| Spot | Arrived | Verdict |
| --- | --- | --- |
| Cellar 1, outlet | 100 | good |
| Cellar 1, corner | 99 | good |
| Cellar 2, outlet | 97 | just below the line |
| Cellar 2, corner | 71 | no |
| Cellar 3, outlet | 0 | no |
| Cellar 3, corner | 0 | no |

The corner of cellar 2 is the worst news, because that is the room that failed in August. 71 of 100 sounds like "mostly works", but losses come in groups. With almost a third missing you will regularly have ten or fifteen quiet minutes, and each of those looks like a dead sensor.

Could we rescue it? An access point in the corridor would probably fix cellar 2, and a second one at the vault door might reach cellar 3. That is about 120 euros, two more devices on the mains, two more things that go dark in a power cut, and still no good answer for the battery. I would not spend money on it.

So the long range radio at 868 MHz. It sends slowly and with little power, but it hears signals far below the noise, down to around minus 125 dBm at the setting I have in mind. Stone and wet cheese weaken it much less than Wi-Fi.

What we lose: the messages must be tiny, 14 bytes instead of a line of text, and the nodes can no longer talk to the internet directly. Somebody has to receive them. That means a receiver with a USB radio stick, inside the building, which passes the readings on to the rented server. I assumed the old mini computer in the office for this, because it is there and it runs all day anyway.`,
      },
      {
        user: `Do it. What do I have to order and what does it cost?`,
        agent: `**152.80 euros.** With the 292 euros from last week we have then spent 444.80 of the 1,800 euros.

| Item | Pieces | Each | Together |
| --- | --- | --- | --- |
| Radio module RFM95, 868 MHz | 9 | 8.90 | 80.10 |
| Antenna with cable, 868 MHz | 9 | 4.30 | 38.70 |
| USB radio stick for the receiver | 1 | 34.00 | 34.00 |
| **Total** | | | **152.80 euros** |

Nine modules and antennas for eight nodes, because one will be soldered the wrong way round. That is no criticism of Marek, it is simply what happens with the first one.

Three warnings for the order and for the soldering:

- **868 MHz, not 433 and not 915.** All three look the same and are often sold on the same page. Only 868 is right for Europe with these antennas.
- **Never switch a module on without its antenna.** The energy has nowhere to go and can destroy the output stage. Please tell Marek this before he starts and not after.
- **The antenna stands upright and outside the box,** at least 20 centimetres away from metal shelves. Its best direction is sideways, so upright antennas in the cellar and an upright antenna at the receiver see each other well.

The node boards stay as they are, only Wi-Fi remains switched off. So nothing from the first order is wasted.

While we wait for the parcel I will write down the message format and the settings of the radio. I assume that nobody else within a few hundred metres uses the same settings, but each message will carry a key so that a stranger's radio cannot put readings into your table.`,
      },
      {
        user: `Ordered. Show me the message format.`,
        agent: `**14 bytes per message, of which 9 carry the reading and 5 protect it.**

| Bytes | Content | Range |
| --- | --- | --- |
| 0 | node number | 1 to 255 |
| 1 | start counter, goes up by one each time the node restarts | 0 to 255 |
| 2 and 3 | message counter since the restart | 0 to 65,535 |
| 4 and 5 | temperature in hundredths of a degree, signed | minus 327 to 327 |
| 6 | humidity in half percent | 0 to 100 |
| 7 | battery, 2.50 volts plus hundredths | 2.50 to 5.05 |
| 8 | flags: bit 0 heater was on, bit 1 door open | |
| 9 to 13 | signature, first 5 bytes of an HMAC over the rest | |

\`\`\`python
import struct, hmac_sha256   # small helper module on the node

def pack(node, start, count, t, h, v, flags, key):
    body = struct.pack(
        ">BBHhBBB",
        node, start, count,
        round(t * 100), round(h * 2), round((v - 2.5) * 100), flags,
    )
    return body + hmac_sha256.sign(key, body)[:5]
\`\`\`

Why two counters: a node that wakes from deep sleep can keep its message counter in the small memory that survives sleep, but not when somebody changes the batteries. Then the message counter starts again at zero, and the start counter, which lives in flash memory, goes up by one. Start and message counter together are never used twice, and we will be glad of that when a message arrives two times.

Why a signature of only 5 bytes: every byte costs time on air. With 40 bits a stranger would have to try about a trillion messages, and at this radio's speed that takes thousands of years. It is not encryption, anybody nearby can read your cellar temperature. I assumed that this is no secret.

**Radio settings:** spreading factor 9, bandwidth 125 kHz, coding rate 4/5, power 14 dBm. One message takes 165 milliseconds on air. In this band each device may send for at most 1 percent of the time. At one message per minute we use 0.28 percent, so there is room for repeats.`,
      },
      {
        user: `Marek asks if the door switches should go on the same nodes. We have three magnetic switches lying around. No, wrong, we don't, they cost 3.40 each.`,
        agent: `**Yes, buy them: 3 pieces for 10.20 euros.** One for each cellar door, connected to the corner node of that cellar. That brings the total to 455 euros.

They are worth more than their price, because the door is the most common harmless reason for a warm cellar. If the system knows that the door has been open for ten minutes, it can tell "somebody is working in there" from "the chiller has stopped". Without the switch we could only guess from the shape of the curve.

For Marek:

- The switch goes between pin 27 and ground. No resistor is needed, because the board has one built in that I switch on in the code.
- The magnet belongs on the moving door, the switch on the frame, at most 10 millimetres apart when closed.
- Two metres of thin two core cable are enough for each. In cellar 3 the corner node is far from the door, so there the switch should go on the outlet node, number 5. I will note that exception in the configuration.

On the software side, the node does not wake up when the door moves. It looks at the switch each time it wakes to measure, and sets bit 1 in the flags. With one reading per minute we know the state of the door to the minute, and that is sufficient. Waking on every movement would cost battery on the days when wheels are carried in and out all morning.

What I would not do is to trust the switch so far that an open door silences the alarm completely. In August nobody was there, but it can just as well happen that somebody forgets to close the door in the evening. That is also a warm cellar and it also needs a call. So the door will be a remark in the message at first, and we will see from the real data whether it should become more.`,
      },
      {
        user: `Good point about the forgotten door. Parcel arrives Saturday they say. What can I do until then?`,
        agent: `**Three things, about two hours in total, and all of them without a soldering iron.**

**1. Prepare the mini computer as the receiver, 45 minutes.** Install a fresh Debian on it, give it a fixed address in the network, and switch off its sleep mode. In the BIOS there is a setting named "restore on power loss" or similar. Set it to "power on". Otherwise the machine stays off after a power cut until somebody presses the button, and nobody will think of it.

**2. Clean up the test, 15 minutes.** The office Wi-Fi password is now in the memory of the desk node. When it becomes a radio node, delete \`WIFI_NAME\` and \`WIFI_PASSWORD\` from its \`config.py\`. A box in a corridor should not carry the key to your network.

**3. Choose the hooks, one hour with Marek.** For each of the seven places decide where the box hangs, with these rules:
- outlet nodes one metre in front of the chiller and not directly in the stream of air, since ice crystals would clog the membrane
- corner nodes at the height of the middle shelf, a hand's width away from the wall, because the wall is colder than the air
- the outside node on the north side under the roof, never in the sun
- every box reachable from the floor or with the small ladder

Take a photo of each place with the number in it. In a year, when somebody else changes the batteries, these seven photos will be the most useful documentation we have.

I will use the time to write the receiver program, so that on Saturday evening you can switch on the first radio node and see something happen. My plan for the week after stays the same: all nodes hanging by 27 September. Wi-Fi was a dead end, but it cost us three days and no money, because the boards stay in use.`,
      },
    ],
  },
  {
    id: 'rindwatch-05',
    date: '2026-09-21',
    title: 'A year on one battery',
    exchanges: [
      {
        user: `Radio works! All six spots 100 out of 100, even the vault corner at minus 108. Marek measured the current: 45 milliamps while awake, awake for 1.5 seconds, and 0.15 milliamps asleep. How long do the batteries last?`,
        agent: `**157 days at one reading per minute, 533 days at one reading every five minutes.** So with the present setting we miss the goal of one year, and with five minutes we pass it comfortably.

The calculation, so that you can repeat it with other numbers:

- Usable charge: two cells with 3,000 mAh each, of which I count 80 percent because of cold and age. That makes 4,800 mAh.
- Asleep: 0.15 mA for 24 hours is 3.6 mAh per day, whatever else happens.
- Awake: 45 mA for 1.5 seconds is 0.01875 mAh per reading.

| Interval | Readings per day | Awake | Asleep | Together | Lasts |
| --- | --- | --- | --- | --- | --- |
| 1 minute | 1,440 | 27.0 mAh | 3.6 mAh | 30.6 mAh | 157 days |
| 2 minutes | 720 | 13.5 mAh | 3.6 mAh | 17.1 mAh | 281 days |
| 5 minutes | 288 | 5.4 mAh | 3.6 mAh | 9.0 mAh | 533 days |
| 10 minutes | 144 | 2.7 mAh | 3.6 mAh | 6.3 mAh | 762 days |

For comparison, the Wi-Fi version: 6 seconds awake at about 120 mA made 0.2 mAh per reading. At one reading per minute that is 288 mAh per day, and the cells would have been empty after not quite 17 days. The test in the cellar has saved us from more than a bad connection.

Beyond five minutes there is little left to gain, because the sleeping current takes over. To go further Marek would have to remove the voltage regulator from the board, and I do not think that is worth it.

And congratulations on the vault. Minus 108 dBm leaves about 17 dB of reserve down to the limit of around minus 125. That is enough for a shelf full of wheels in the way and for a wet day.`,
      },
      {
        user: `Then we change to every 5 minutes. I want to change batteries once a year, in July when the cellars are emptiest. Does the slower rhythm hurt the alarm?`,
        agent: `**It costs at most 4 minutes of delay, on a room that needs well over an hour to become dangerous. Five minutes it is, for all nodes, from today.** The one minute setting was only for the test phase and is no longer valid.

What changes with it:

- **Node:** \`INTERVAL_S = 300\` in each \`config.py\`.
- **Silence:** 15 minutes without a message now means three missed messages and no longer fifteen. That is too nervous. I raise it to 20 minutes, which is four in a row.
- **Storage:** 2,304 rows per day with 8 nodes, about 841,000 per year. A year takes roughly 40 megabytes.
- **Time on air:** 0.055 percent, far below the permitted 1 percent. That gives us room to send each message a second time when no confirmation comes back.

One thing I would add. The room changes slowly, but it is worth looking more closely when something is happening. So: if the temperature differs by more than 0.5 degrees from the previous reading, the node takes the next reading after 60 seconds instead of 300. On a normal day this occurs only during defrosting and when the door is open. I estimate 60 extra readings per day in the worst room, about 1.1 mAh, and we still reach more than 470 days.

\`\`\`python
last = rtc_memory.read_last_temperature()
fast = last is not None and abs(temperature - last) > 0.5
machine.deepsleep((60 if fast else config.INTERVAL_S) * 1000)
\`\`\`

**Battery change:** once a year in July, all nodes on the same day. With 533 days on paper and a change after 365 we use about two thirds of the charge. Even a node that is much worse than calculated should reach the date. I have noted July as the fixed month.`,
      },
      {
        user: `Perfect. Show me the receiver program for the mini computer, the short version.`,
        agent: `**38 lines. It takes bytes from the USB stick, checks the signature, and hands clean readings to the server.**

\`\`\`python
# receiver.py, runs on the mini computer in the office
import hashlib, hmac, json, struct, time
import paho.mqtt.client as mqtt
import serial

KEYS = json.load(open("/etc/rindwatch/keys.json"))     # {"1": "hex", ...}
stick = serial.Serial("/dev/rindwatch-stick", 115200, timeout=1)

client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
client.tls_set()
client.username_pw_set("receiver", open("/etc/rindwatch/broker").read().strip())
client.connect_async("rented-server", 8883)
client.loop_start()

def frames():
    """The stick prints one line per message: signal, space, bytes as hex."""
    while True:
        line = stick.readline().decode("ascii", "ignore").strip()
        if line:
            signal, _, data = line.partition(" ")
            yield int(signal), bytes.fromhex(data)

for signal, frame in frames():
    if len(frame) != 14:
        continue
    body, signature = frame[:9], frame[9:]
    node, start, count, t, h, v, flags = struct.unpack(">BBHhBBB", body)
    key = KEYS.get(str(node))
    if not key:
        continue
    expected = hmac.new(bytes.fromhex(key), body, hashlib.sha256).digest()[:5]
    if not hmac.compare_digest(expected, signature):
        continue
    stick.write(f"ACK {node} {start} {count}\\n".encode())
    client.publish(f"rindwatch/{node}", json.dumps({
        "t": t / 100, "h": h / 2, "v": 2.5 + v / 100,
        "door": bool(flags & 2), "start": start, "count": count,
        "signal": signal, "at": int(time.time()),
    }), qos=1)
\`\`\`

Two details. The receiver now sends the time of arrival with the message, because during a dead internet line the messages wait in the queue and are delivered later. The server must use this time and no longer its own clock.

And \`/dev/rindwatch-stick\` is a fixed name that you create with a udev rule. Otherwise the stick is called \`ttyUSB0\` today and \`ttyUSB1\` after the next restart, and the program looks at the wrong port.

I assumed that the queue in memory is enough. If the mini computer itself restarts while the line is dead, the readings of those minutes are lost.`,
      },
      {
        user: `All nodes hang now, a week ahead! Marek is proud. First readings: cellar 1 12.1 and 12.4, cellar 2 11.8 and 12.6, cellar 3 9.9 and 10.2, outside 17.`,
        agent: `**The largest difference inside a room is 0.8 degrees, in cellar 2, and every cellar is within 0.6 degrees of its target.** That is a very healthy start. Please pass a compliment to Marek.

| Cellar | Target | Outlet | Corner | Difference |
| --- | --- | --- | --- | --- |
| 1 | 12 | 12.1 | 12.4 | 0.3 |
| 2 | 12 | 11.8 | 12.6 | 0.8 |
| 3 | 10 | 9.9 | 10.2 | 0.3 |

What I read from it:

- **Cellar 2** has the largest spread, which is plausible, since it is the largest room and the shelves block the stream of air. 0.8 is normal for now. I will keep it as the starting value. If it goes beyond 1.5 for a day, I would ask Marek to look at the fan.
- **Cellar 3** is very even. Thick stone hardly notices what time of day it is. If something happens there it will happen slowly, and that is good news for the most expensive wheels.
- **The corner is always warmer than the outlet.** This is how it should be, and it means that alarms should look at the corner node, since the cheese stands there. The outlet node shows the defrost cycles and would only cause noise.

For the coming days I would like you to do nothing except one experiment: on a quiet morning switch the chiller of cellar 2 off for 60 minutes with Marek standing beside it, and note the exact time. Then we replace my guess of 1.1 degrees per hour with a measured number. The wheels will not notice, their core changes by perhaps a tenth of a degree in an hour.

Until we have rules nothing will wake you. If you want to look at the numbers now and then, \`rindwatch-node list\` on the server shows the nodes, and I will extend it to show the latest reading too.`,
      },
      {
        user: `A day later, experiment done: chiller off from 7:00 to 8:00 this morning, the corner node went from 12.5 to 13.6.`,
        agent: `**1.1 degrees in 60 minutes. The guess was right, and now it is a measurement.** Cellar 2 warms by 1.1 degrees per hour when the chiller is off.

With this number the timeline of a failure in cellar 2 looks like this, starting at 12.5 in the corner:

| Time after the failure | Corner node |
| --- | --- |
| 1 hour | 13.6 |
| 1 hour 22 minutes | 14.0 |
| 2 hours | 14.7 |
| 3 hours | about 15.7 |

After three hours it will be a little slower than the straight line, because the outside is not that much warmer in autumn. In August it was more than 30 degrees outside, so on a hot day I would expect a faster start, perhaps 1.4 per hour. I would treat 1.1 as the autumn value and repeat the experiment in July, on the day the batteries are changed.

What this gives us for the alarm: between "the chiller stops" and "the cheese is in danger" there are several hours. As a danger line I take 16 degrees for more than four hours, and correct me if your experience says otherwise. We can afford to wait a quarter or half an hour before we wake somebody, to be sure that it is not a defrost cycle or an open door. The time for waiting has to be chosen from real curves, and by Thursday we will have three days of them.

So Thursday is for the rules: at which temperature, after how many minutes, who gets the message, and what happens when that person does not answer. Please talk to Marek until then about the last point. A system that wakes one single person has a weak spot, and that is the night when this person's phone is empty.`,
      },
    ],
  },
  {
    id: 'rindwatch-06',
    date: '2026-09-24',
    title: 'The first alarm rules',
    exchanges: [
      {
        user: `Alarm rules today. I talked to Marek: he will take it as the second person. If I don't answer, he gets it. What limits do you suggest?`,
        agent: `**14 degrees for 15 minutes in cellars 1 and 2, and 12 degrees for 15 minutes in cellar 3.** Both are 2 degrees above the target, so there is one rule for all rooms: target plus 2, for 15 minutes, measured at the corner node.

Why these numbers, using the three days of data we have:

- **Defrosting:** at the outlet up to 15.2 degrees for 12 minutes, but in the corner never more than 12.9. Since we look at the corner, defrosting stays invisible.
- **Real failure in cellar 2:** the corner reaches 14.0 after about 1 hour 22 minutes, plus 15 minutes of waiting. The first message goes out about 1 hour and 40 minutes after the chiller stops. At that moment the wheels are still completely fine.
- **Door:** in these three days nobody turned wheels, so I have no curve for a long morning with an open door. This is the gap in my reasoning. I will be careful with the word "final" until we have seen it.

The order of messages:

| Minutes after the limit is broken | What happens |
| --- | --- |
| 15 | text message to you |
| 25 | no answer: text message to Marek, and a second one to you |
| 40 | no answer from either: both again, every 15 minutes, until somebody answers |

Answering means sending "ok" back. After that the system is quiet for 2 hours for this cellar and then checks again. If the room is still too warm, it starts from the beginning.

What a message looks like: \`Cellar 2 is at 14.2, target 12, rising for 48 min. Door closed. Answer ok.\` It is short enough for one text message, and it holds the three things you need to decide if you must get up: how warm, how fast, and whether somebody is in there.`,
      },
      {
        user: `Before I say yes: is there also a point where it gets serious? I mean a second level, when it is not only warm but the cheese is really suffering.`,
        agent: `**Yes: 16 degrees for one hour, or 4 degrees above the target in the vault. From there it calls everybody at once and no longer in turn.**

The first level says "somebody should look at this". The second says "stop what you are doing and move cheese". They need different messages, because the right action is a different one.

| | First level | Second level |
| --- | --- | --- |
| Limit, cellars 1 and 2 | 14 degrees | 16 degrees |
| Limit, cellar 3 | 12 degrees | 14 degrees |
| Waiting time | 15 minutes | 60 minutes |
| Who | one after the other | everybody at the same time |
| "ok" makes it quiet for | 2 hours | 30 minutes |
| What the message says | cellar, temperature, door | the same, and "move the youngest wheels first" |

Where does 16 come from? On Monday I assumed 16 degrees for more than four hours as the danger line. A wheel of 4.2 kg follows the air slowly. By a rough calculation its core needs 6 to 8 hours to cover half of the distance to a new air temperature. So after one hour at 16 degrees the rind is warm and the core still at about 12.4. We have reached the point where things begin to go wrong, but nothing has been lost, and three hours remain to do something about it.

When does it come in a real failure? Cellar 2 starts at 12.5 and gains 1.1 degrees per hour, a little less later on. It reaches 16 after about 3 hours and 20 minutes, plus one hour of waiting. So the second level rings about 4 hours and 20 minutes after the chiller has stopped. If the first level has worked, nobody will ever hear it. It exists for the night when somebody answers "ok" half asleep, turns over and forgets the matter.

That is also the reason for the short silence of only 30 minutes. An "ok" on the first level may be a promise. On the second level I want to see the temperature fall before I believe it.

I took the limits for the core from general knowledge about semi hard cheese and not from your cellar. If your master cheesemaker has a different number, it is one line in the configuration.`,
      },
      {
        user: `Good, take these. How do we send the messages?`,
        agent: `**With a USB stick with a mobile card on the mini computer: 48 euros once and 5 euros a month.** That brings the total to 503 euros.

I looked at three ways:

| Way | Cost | Works without internet | Works in a power cut |
| --- | --- | --- | --- |
| Push message through an app | 0 | no | no |
| Text message service on the internet | about 8 cents each | no | no |
| Own stick with a prepaid card | 48 euros, 5 a month | yes | yes, with backup power |

The two cheap ways need exactly the internet line that may be gone in a thunderstorm. A push message has another weakness: phones silence it at night, while a text message from a known number can be allowed to ring through. Please save the number of the card in both phones as an emergency contact, so that it rings even in the silent mode. Try that once, since every phone hides this setting somewhere else.

One consequence that I want to point out. The stick is plugged into the mini computer in your office, but the rules run on the rented server. So the server decides and has to tell the mini computer to send. If the line is dead the server cannot reach it. For the moment I accept this, since a silent building triggers a message through the server's own second way, a plain email. But it is not beautiful, and I am noting it as an open point.

Sending is done with \`gammu\`, a small program that has been doing this for twenty years:

\`\`\`bash
echo "Cellar 2 is at 14.2, target 12, rising for 48 min. Door closed. Answer ok." \\
  | gammu-smsd-inject TEXT "$PHONE_INES"
\`\`\`

The numbers are kept in \`/etc/rindwatch/people.json\` on the machine and never in the code. I assume that you and Marek are the only two people for now.`,
      },
      {
        user: `Stick is ordered. Write the rule check please, and make it testable, I don't want to heat up a cellar each time.`,
        agent: `**One function without any clock or database inside: it gets a list of readings and returns the state. Below with five tests.**

\`\`\`python
# rules.py
from dataclasses import dataclass

LIMIT_ABOVE_TARGET = 2.0
HOLD_S = 15 * 60

@dataclass(frozen=True)
class Reading:
    at: int          # seconds, UTC
    temp_c: float

def too_warm_since(readings, target_c, limit=LIMIT_ABOVE_TARGET):
    """Start of the present warm phase, or None. Readings in order of time."""
    since = None
    for r in readings:
        if r.temp_c > target_c + limit:
            since = since if since is not None else r.at
        else:
            since = None
    return since

def alarm(readings, target_c, now, hold_s=HOLD_S):
    since = too_warm_since(readings, target_c)
    return since is not None and now - since >= hold_s
\`\`\`

\`\`\`python
# test_rules.py
from rules import Reading, alarm

def every_5_min(*temps):
    return [Reading(i * 300, t) for i, t in enumerate(temps)]

def test_normal_day_is_quiet():
    assert not alarm(every_5_min(12.4, 12.6, 12.5), 12, now=900)

def test_warm_for_15_minutes_rings():
    assert alarm(every_5_min(12.5, 14.1, 14.3, 14.5, 14.6), 12, now=1200)

def test_short_peak_is_quiet():
    assert not alarm(every_5_min(12.5, 14.4, 14.2, 13.1), 12, now=900)

def test_one_cool_reading_starts_the_count_again():
    assert not alarm(every_5_min(14.2, 14.3, 13.9, 14.1), 12, now=1000)

def test_vault_has_its_own_target():
    assert alarm(every_5_min(12.1, 12.2, 12.3, 12.4), 10, now=900)
\`\`\`

Both numbers stand at the top of the file, and every test names the behaviour it protects. When we change the limits later, the tests tell us which behaviour changes with them.

I made one decision that you should know about: one single cool reading resets the count. That makes the rule quieter and slower. If a sensor flickers around the limit, it could delay an alarm. If this ever happens in the data, we take the middle value of three readings.`,
      },
      {
        user: `All green. And what if the message is never answered because we both sleep like stones?`,
        agent: `**After 40 minutes without an answer a siren in the yard: 27 euros, but I would wait with buying it.** First the reasoning, because more noise is not always more safety.

At present the messages repeat every 15 minutes until somebody answers. Two people, each with a phone that rings through at night. If both do not hear four messages in an hour, then the reason is probably not deep sleep. More likely the phones have no reception, are switched off, or the stick has failed. A siren helps against the first two, and nothing helps against the third except noticing it beforehand.

So the better investment is a **test message every Monday at 9:00**: "Rindwatch is alive. All 7 nodes heard in the last 20 minutes. Lowest battery 4.02 volts." If this message does not arrive on a Monday morning, you know that something is broken, on a working day, in daylight. It costs nothing. That is the sign of life I spoke about at the very beginning.

What could go into it:

- number of nodes heard, with the names of missing ones
- lowest battery and which node it belongs to
- number of alarms in the past week
- warmest reading in each cellar

A third person would help more than a siren. Is there somebody who lives close by? If so, I would put this person in third place, after 40 minutes, and only for the nights. You do not have to decide now, the list in \`people.json\` can take any number of names in order.

I will build the Monday message now and leave the siren on the list of things we may buy. I assumed that the message goes to you only. Marek does not need it unless you are on holiday, and then you change the order in the file.`,
      },
      {
        user: `Monday message yes, siren no. Juno, our apprentice, lives next door, she can be third. Anything else before this goes live?`,
        agent: `**Three checks, and then it goes live tonight.**

1. **A real alarm once.** Take the spare, node 8, put it in the table as cellar 2 with a target of 12, and hold it in your warm hand for 20 minutes. Do not answer the first message. After 10 more minutes Marek must get his, and after 25 more minutes Juno gets hers. Then answer "ok" and check that it becomes quiet. This tests the sensor, the radio, the receiver, the server, the rule, the stick and three phones in one go.

2. **A silent node.** Take the battery out of node 8. After 20 minutes there must be a message that names the node, the place, and the time of the last reading. This message does not repeat at night. A silent sensor alone is a matter for the morning, unless both nodes in a cellar are silent.

3. **Tell people.** Juno should know what she has agreed to. In one sentence: if your phone rings at night with this number, look at which cellar it is, go there, and call Ines until she wakes up. She does not have to repair anything.

The order of people is now: you, after 10 minutes Marek, after 25 minutes Juno. I have written the siren down as decided against, so that we do not discuss it again next month.

**Live from tonight:** target plus 2 degrees for 15 minutes at the corner node, message by text, Monday sign of life at 9:00.

What I still do not know is how the rooms behave on a morning when wheels are turned. When is the next one? I assume early October, when the new batch comes in, and I will look at the curve afterwards. If the system rings in the first weeks without a reason, please do not simply mute it. Note the time and what happened in the room. False alarms are the most useful data we will get, as long as they are written down.`,
      },
    ],
  },
  {
    id: 'rindwatch-07',
    date: '2026-09-29',
    title: 'Readings that come twice',
    exchanges: [
      {
        user: `Something is odd. Yesterday the table has 2,611 rows, we expect 2,016 with 7 nodes. And the weekly average of cellar 2 looks wrong. Can you find it?`,
        agent: `**595 rows too many, about 30 percent. My first suspicion is that messages arrive twice, because the node repeats when it does not hear the confirmation.**

The mechanism would be this. The node sends, the receiver stores and confirms, the confirmation gets lost on the way back, and the node sends the same message again. The receiver has no memory, so it passes the message on a second time. The second copy arrives a few seconds later, therefore \`at\` is different, and our primary key of node and time does not catch it.

Please run this. It shows whether the same counter was stored more than once:

\`\`\`sql
SELECT node_id, start, count, COUNT(*) AS copies,
       MAX(at) - MIN(at) AS seconds_apart
  FROM reading
 WHERE at >= strftime('%s', '2026-09-28') AND at < strftime('%s', '2026-09-29')
 GROUP BY node_id, start, count
HAVING copies > 1
 ORDER BY copies DESC
 LIMIT 20;
\`\`\`

What I expect: many pairs that lie 2 to 6 seconds apart, most of them from nodes 5 and 6 in the vault, since the way back is weakest there.

Part of the surplus can be harmless as well. We agreed that a node measures again after 60 seconds when the temperature jumps by more than half a degree. These are real readings with their own counter. They should not appear in the result of this query.

Why the average is wrong: an average over rows gives a doubled reading double weight. During a door opening the node measures more often, so warm minutes count more than cool ones. The average must be weighted by time and not by rows, even when the duplicates are gone. That is a second mistake, and it is mine.`,
      },
      {
        user: `You were right, 412 pairs, mostly node 5 and 6, 3 seconds apart. So 183 are the fast ones. Fix?`,
        agent: `**Two changes: the key of the table becomes node, start counter and message counter, and the averages are calculated per hour.** 412 plus 183 is 595, so every extra row is explained.

**1. Make a second copy impossible.**

\`\`\`sql
BEGIN;
CREATE TABLE reading_new (
  node_id   INTEGER NOT NULL REFERENCES node(id),
  start     INTEGER NOT NULL,
  count     INTEGER NOT NULL,
  at        INTEGER NOT NULL,
  temp_c    REAL NOT NULL,
  humidity  REAL NOT NULL,
  battery_v REAL,
  door_open INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (node_id, start, count)
) WITHOUT ROWID;

INSERT OR IGNORE INTO reading_new
SELECT node_id, start, count, at, temp_c, humidity, battery_v, door_open
  FROM reading ORDER BY at;

DROP TABLE reading;
ALTER TABLE reading_new RENAME TO reading;
CREATE INDEX reading_by_time ON reading (node_id, at);
COMMIT;
\`\`\`

\`INSERT OR IGNORE\` keeps the first copy because of the \`ORDER BY at\`. In the service the insert becomes \`INSERT OR IGNORE\` as well. The index on node and time replaces what the old key did for the question "the last hour of node 4".

**2. Honest averages.** First the average of each hour, then the average of the hours:

\`\`\`sql
SELECT AVG(hourly) FROM (
  SELECT AVG(temp_c) AS hourly
    FROM reading
   WHERE node_id = 4 AND at >= :from AND at < :to
   GROUP BY at / 3600
);
\`\`\`

Please make a copy of the file with \`.backup\` before you start. The change takes less than a second, but a copy costs nothing.

One limit remains. The start counter is a single byte, so it begins again at zero after 256 restarts. With one battery change per year this will not trouble us, but a loose battery contact that restarts a node a hundred times a day would get there. That is why I would also show the start counter in the Monday message when it jumps.`,
      },
      {
        user: `Migration done, 2,199 rows for yesterday now, average makes sense. Can we also stop the nodes from sending twice so often?`,
        agent: `**Yes: lengthen the listening time from 200 to 600 milliseconds. That should reduce the repeats from 412 to a few dozen per day, and it costs about 26 mAh per node and year.**

2,199 rows are exactly the 2,016 regular readings and the 183 fast ones, by the way. The table is right now.

The reason for the lost confirmations: after sending, the node listens for 200 milliseconds. The confirmation alone takes about 145 milliseconds on air, and before that the USB stick has to switch from receiving to sending, which I estimated at 20 milliseconds. In the vault the real time is probably longer, because the program on the mini computer is sometimes busy with something else for a moment. If the answer begins 80 milliseconds late, the node is already asleep.

What it costs: listening takes about 12 mA. 400 milliseconds more, 288 times a day, makes 0.38 mAh per day if the node always used the whole time. But it goes to sleep as soon as the confirmation is there, and that normally happens after about 200 milliseconds. So the real extra cost is far below that, about 0.07 mAh per day.

\`\`\`python
def send_with_confirmation(radio, frame, tries=3):
    for attempt in range(tries):
        radio.send(frame)
        if radio.wait_for_ack(frame[:4], timeout_ms=600):
            return True
        time.sleep_ms(200 + 300 * attempt + frame[0] * 20)
    return False
\`\`\`

The last line makes the nodes wait for different times before they repeat, depending on their number. Otherwise two nodes that collided once would collide again at the next attempt.

I assume you will update the nodes one after the other during the next battery check or whenever you are down there. There is no hurry, since duplicates no longer do any harm.`,
      },
      {
        user: `Updating seven nodes by hand with a laptop on a ladder is annoying. Can't they fetch the new program over the radio?`,
        agent: `**Not sensibly: one update of 30 kilobytes would take about 12 minutes on air per node, and the permitted 1 percent allows only 36 seconds per hour.** At that rate a single node would need about 20 hours. So no updates over this radio.

The calculation: at spreading factor 9 a message with 100 useful bytes occupies the air for about 0.7 seconds with everything that belongs to it. 30,000 bytes are 300 such messages, that is 210 seconds without a single loss. Add the confirmations, the repeats and the checks, and it becomes roughly 12 minutes. On top of that the node would have to listen all the time, which costs battery.

I looked at two ways around it:

- **Switch on Wi-Fi for the update only.** The boards have it. But in cellar 3 there is no network, as we know, and in the corner of cellar 2 it is poor. So it would work only for the nodes that are easy to reach anyway.
- **Bring the network along.** You stand in the cellar with your phone as an access point. The node sees a certain network name when it wakes, connects, fetches the new program from your phone and checks its signature. No ladder, no cable, about two minutes per node.

The second one is charming, and I would still not build it now. A failed update leaves a node that does not wake up any more, and then you need the ladder and the laptop after all. To make it safe we would need two program areas and a way back to the old one. That is two days of work to save perhaps an hour per year.

What makes the manual way less annoying, for free:

1. Put everything that changes often into \`config.py\`. Most updates are then a matter of one line.
2. Take the box down and do it on a table, not on the ladder. The hook is there for that purpose.
3. Collect changes and install them with the battery change in July, unless something is really broken.

I assume that we will change the program on the nodes two or three more times before the meeting and hardly ever after that. The rules, which we will change more often, do not live on the nodes at all.`,
      },
      {
        user: `I'd like tests before I touch the service again. What is worth testing and what isn't?`,
        agent: `**Seven tests are worth it, and I would stop there.** A test earns its place when the fault would stay unnoticed or would ring at night.

**Worth testing:**

1. The same message twice gives one row. That is the fault we have just had.
2. After a battery change, start counter 1 and message counter 0, the reading is stored and not mistaken for an old one.
3. A message with a wrong signature is dropped.
4. A temperature below zero survives the packing. Signed and unsigned numbers are easily mixed up, and the outside node will be the first to find out in December.
5. The hour that occurs twice on 25 October: readings at 2:30 summer time and 2:30 winter time are one hour apart and in the right order.
6. A reading that was delayed by a dead line is stored with its own time and not with the time of arrival.
7. The average of a day with a doubled fast hour is equal to the average without it.

**Not worth testing:**

- that SQLite can store and count, others have done that
- the text of the Monday message, since you read it every Monday
- the radio library, because a test on the computer would only test our own imitation of it

Number 5 as an example, because it is the least obvious one:

\`\`\`python
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

def test_the_hour_that_happens_twice():
    first = datetime(2026, 10, 25, 0, 30, tzinfo=timezone.utc)
    second = datetime(2026, 10, 25, 1, 30, tzinfo=timezone.utc)
    local = ZoneInfo("Europe/Paris")
    assert first.astimezone(local).strftime("%H:%M") == "02:30"
    assert second.astimezone(local).strftime("%H:%M") == "02:30"
    assert second.timestamp() - first.timestamp() == 3600
\`\`\`

I would run them with \`pytest\` before every change on the server, by hand. An automatic build for a project with one developer is more machinery than it is worth here. I took it that the co-op is in the Paris time zone; if not, change the one line.`,
      },
      {
        user: `Paris time zone is right. All seven pass. I feel much better about this now.`,
        agent: `**7 of 7, and three weeks and two days until the board meeting.** That is a good place to be. Where things stand after today:

**Done**
- seven nodes hang and send every 5 minutes, or every minute while the temperature is moving quickly
- duplicates can no longer enter the table, and the old ones are gone
- averages are weighted by time
- alarms go to you, then Marek, then Juno
- sign of life every Monday at 9:00

**Known and accepted**
- the server decides and the mini computer sends the message, so a dead internet line sits in the middle of the chain
- a restart of the mini computer during a dead line loses a few readings

**Open**
- the curve of a morning with open doors, I still have not seen one with the alarm running
- humidity is recorded but not yet checked against anything
- backup power for the mini computer
- a page to look at, for you and for the board

I would take the first open point next, since it decides whether you will still trust the alarms in October. After that the backup power, and the page at the end. The page is what the board will see, but it is also the part with the least risk.

One small request for the logbook. When you or Marek change something on site, a moved sensor, a repaired door seal, a new fan, please write one line with date and cellar. In a year the curves will show a step on that day, and without the line nobody will be able to say why. A paper notebook beside the door of cellar 1 is entirely sufficient.`,
      },
    ],
  },
  {
    id: 'rindwatch-08',
    date: '2026-10-02',
    title: 'The night without internet',
    exchanges: [
      {
        user: `We had an outage. Last night the internet line of the whole village was down from 21:50 to 1:00. I got an email at 22:12 that the building is silent, which I read this morning. Nobody was woken. Cellars were fine but that is not what we want.`,
        agent: `**3 hours and 10 minutes blind, and the alarm chain was cut in the middle.** If the chiller of cellar 2 had failed at 21:50, the room would have been at about 15.5 degrees by 1:00 and no phone would have rung.

What happened, step by step:

1. The line went down at 21:50. The nodes and the receiver kept working and the readings waited in the queue.
2. The server heard nothing. After 20 minutes it decided that the building was silent, 22:10.
3. It wanted to send a text message. For that it needs the stick, the stick is on the mini computer, and the mini computer is behind the dead line.
4. It used its second way, the email, at 22:12. An email does not wake anybody.

I noted this weak spot on 24 September and accepted it. That was the wrong call, and so was my recommendation of 14 September to rent the server. I argued that a server outside notices when the building is dead. That is true, but I gave it the wrong job. It makes the decisions, and decisions have to be made where the sensors and the stick are.

The parts that belong together are the readings, the rule and the sending of the message. All three must be in the building and must work without the internet. What belongs outside is only one question: is the building still alive?

So my proposal is to turn it around. **Rindwatch moves completely to the mini computer in the office.** Outside remains a very small watcher that does nothing except wait for a sign of life. If the line is dead, the alarm for the cheese still works. If the whole building is dead, the watcher outside reports it.

The queue was useful at least: all readings of the night arrived at 1:00 with their correct times, so the curve has no gap.`,
      },
      {
        user: `Agreed, move everything to the mini computer. Do we still need to pay for the server then?`,
        agent: `**No, cancel it: that saves 6 euros a month, and the running cost falls from 11 to 5 euros.** Only the prepaid card for the text messages remains.

The watcher outside is so small that it fits on something the co-op has anyway. You told me that nobody should have to look after a server, and your web space with the shop page can run a small PHP script at no extra cost. It needs two things:

- a file that the mini computer touches every 5 minutes with a signed request
- a job that runs every 10 minutes and looks at how old the file is

If the sign of life is older than 30 minutes, the script sends a message to you through the text message service on the internet, for about 8 cents. I rejected this service on 24 September as the main way, because it depends on the line. Here it is in the right place: it is used only when the building is unreachable, and the script itself stands outside.

\`\`\`php
<?php // alive.php?ts=...&sig=...
$key = trim(file_get_contents(__DIR__ . '/../private/alive.key'));
$ts  = (int)($_GET['ts'] ?? 0);
$sig = (string)($_GET['sig'] ?? '');
if (abs(time() - $ts) > 300 || !hash_equals(hash_hmac('sha256', (string)$ts, $key), $sig)) {
    http_response_code(403);
    exit;
}
file_put_contents(__DIR__ . '/../private/alive.txt', (string)$ts);
echo 'ok';
\`\`\`

What this watcher cannot tell apart is a dead line and a dead building, and it does not need to. The message says: "No sign of life from the office for 30 minutes. The cellar alarm works without internet. Look only if there is a power cut as well." So you can turn over and go on sleeping if the light on your clock is on.

I assume you will keep the server until the end of the month as a reserve and then end the contract.`,
      },
      {
        user: `Makes sense. Give me the steps for the move. I want to do it this afternoon.`,
        agent: `**Eight steps, about 50 minutes, with no more than 5 minutes without an alarm.**

1. **Copy the program.** \`git clone\` the repository to \`/opt/rindwatch\` on the mini computer, create the environment, run the seven tests.
2. **Install the broker** on the mini computer, listening only on \`127.0.0.1\`. From now on nobody outside needs to talk to it.
3. **Stop the service on the server.** From this moment the queue in the receiver collects the readings.
4. **Copy the data:** \`sqlite3 rindwatch.db ".backup move.db"\` on the server, fetch the file with \`scp\`, put it in \`/var/lib/rindwatch/\`.
5. **Change one line in the receiver:** the address is now \`localhost\`. Restart it. The queue in memory is lost with the restart, so do steps 3 to 5 quickly one after the other. At worst one reading per node is missing.
6. **Start the service** on the mini computer, and look at the log until all seven nodes have been heard. That takes at most 5 minutes.
7. **Put \`alive.php\` on the web space,** start the timer on the mini computer, and check that the file outside gets younger.
8. **Two tests.** Pull the network cable, hold node 8 in your hand for 20 minutes, and see whether the message arrives although the line is out. Then leave the cable out for 35 minutes and see whether the watcher outside reports.

Test 8 is the reason for the whole move, so please do not skip it, even if everything looks good.

For the nightly copy we turn the direction around. Until now the server's file was copied to the office. From now on the mini computer writes its copy to the USB drive in the drawer, and once a week the web space gets an encrypted one. If the mini computer dies we lose at most a day.

How to go back if something fails: start the service on the server again and put the old address back in the receiver. That is why the server stays until the end of October.`,
      },
      {
        user: `All eight done, both tests worked, my phone rang with the cable pulled out! Now the backup power. Which one?`,
        agent: `**A small one with 600 VA for 89 euros. It keeps our devices running for about 40 minutes.** Total spent is then 592 euros.

What has to stay alive in a power cut, as measured or from the label:

| Device | Power |
| --- | --- |
| Mini computer | 22 watts |
| Mobile stick and radio stick | 4 watts, fed by the mini computer |
| Internet router | 9 watts |
| **Together** | **35 watts** |

A device of this size stores about 7 Ah at 12 volts, which is 84 watt hours. After losses and with a battery that is no longer new, I count about 30 percent usable: 25 watt hours. At 35 watts that is a good 40 minutes. The label promises more, but labels are written with a fresh battery.

40 minutes is not a night. But the time has one purpose only, to send messages. A power cut stops all three chillers at once, and that is the worst case we have. So we need a rule of its own, which does not wait for the temperature:

- **Power gone for 3 minutes:** text message to you and Marek at once, "Power cut in the building, chillers are off. Cellar 2 warms by about 1.1 degrees per hour."
- **Battery at 20 percent:** a last message, "I am switching off in a few minutes. From now on nobody is watching."
- **Power back:** a message, and the machine starts by itself. You already set that in the BIOS.

The small device reports its state over USB, and \`nut\` reads it on Debian. The sensors do not care, they have their own batteries, and their readings are simply not heard during that time.

I took it that the office stays dry and below 30 degrees. These batteries age quickly in the heat. Write the purchase date on it with the paint pen, after four years it needs a new battery.`,
      },
      {
        user: `Ordered. Please sum up what changed today, I'll forget otherwise.`,
        agent: `**Changes of 2 October: 4 decisions, 2 of them reverse earlier ones.**

**Reversed**
- The program no longer runs on the rented server. It runs on the mini computer in the office, together with the data, the rule and the stick. Reason: during the outage of last night, 21:50 to 1:00, the server could not reach the stick.
- The server is no longer needed. It stays until the end of October as a reserve and is then cancelled. The running cost falls from 11 to 5 euros a month.

**Added**
- A watcher outside, a small script on the web space. If the sign of life is older than 30 minutes, it sends you a text message.
- Backup power, 600 VA, 89 euros, on its way. It gives about 40 minutes and a message of its own when the power fails.

**Unchanged**
- Interval 5 minutes, faster while the temperature moves
- Alarm at target plus 2 degrees for 15 minutes, corner node
- Order: you, after 10 minutes Marek, after 25 minutes Juno
- Sign of life on Mondays at 9:00

**Money:** 592 of 1,800 euros spent. 1,208 euros are left.

**Next:** we still have not looked at a morning with open doors. In October the wheels are turned every Tuesday and Friday, and today was the first of these mornings. So there should be a curve already, and if your phone rang this morning I would like to know the time.

Something for the logbook at cellar 1: "2 October, program moved to the office computer." If the curves look different from this day on, it is probably the move and not the cheese.`,
      },
    ],
  },
  {
    id: 'rindwatch-09',
    date: '2026-10-06',
    title: 'Three alarms for nothing',
    exchanges: [
      {
        user: `OK so here is the thing: three false alarms in five days. Friday 9:40, Friday 10:55, and today 9:25. Always cellar 2, always when they turn wheels with the door open. Marek is starting to ignore it. Fix it please before he mutes the number.`,
        agent: `**The door curve explains all three: the corner went above 14 for 16 to 17 minutes, and our rule waits for 15.** We missed quiet by two minutes.

From the table, corner node of cellar 2:

| Morning | Door open | Highest | Above 14.0 for | Above 13.5 for |
| --- | --- | --- | --- | --- |
| Friday, 9:10 to 9:36 | 26 min | 14.6 | 17 min | 22 min |
| Friday, 10:28 to 10:51 | 23 min | 14.4 | 16 min | 21 min |
| Tuesday, 8:55 to 9:22 | 27 min | 14.6 | 17 min | 22 min |

After the door is closed the room needs only about 10 minutes to come back. This is the great difference to a failure. An open door gives a hill, a dead chiller gives a ramp that does not end.

Three possible repairs:

1. **Silence the alarm while the door is open.** The simplest way, and I am against it. A door that is forgotten in the evening is a real danger, and then we would be silent exactly when it counts.
2. **Raise the limit** to 15 degrees. The hills stay below it. But a real failure would be noticed almost an hour later.
3. **Lower the limit and wait longer.** Above 13.5 for 30 minutes. The longest hill lasted 22 minutes above 13.5, so that leaves 8 minutes of room.

The third looks odd at first, since a lower limit sounds like more alarms. But the hills are short, and the time is a much better filter than the height.

I recommend the third. It is not only quieter, it is also faster in the case that matters. Starting at 12.5 degrees: the old rule needs 82 minutes to 14.0 plus 15, together 97. The new one needs 55 minutes to 13.5 plus 30, together 85 minutes.`,
      },
      {
        user: `Quieter and 12 minutes faster, I like it. Change it. And for cellar 3?`,
        agent: `**New rule: 1.5 degrees above the target for 30 minutes. That means 13.5 degrees in cellars 1 and 2, and 11.5 degrees in cellar 3.** The old rule, 14 degrees for 15 minutes, is no longer valid, and neither is the 12 degrees in the vault.

The change is two numbers in \`rules.py\`:

\`\`\`python
LIMIT_ABOVE_TARGET = 1.5     # was 2.0 until 6 October 2026
HOLD_S = 30 * 60             # was 15 minutes
\`\`\`

I replayed the past two weeks with the new numbers, from 21 September until this morning:

| Rule | Alarms in total | False ones | Experiment of 22 September recognised |
| --- | --- | --- | --- |
| plus 2.0 for 15 minutes | 3 | 3 | no, only 60 minutes long |
| plus 1.5 for 30 minutes | 0 | 0 | no, the room cooled again in time |

To be sure that the new rule rings at all I built an artificial failure: the curve of the experiment continued with 1.1 degrees per hour. The alarm comes after 85 minutes, as calculated.

For the vault I have no curve with an open door, because it was opened for only a few minutes at a time. The stone holds the temperature so well that I do not expect a problem there. If wheels are turned in cellar 3 for a longer time, I will look at it again.

Two of the tests have to change, because they protect the old behaviour: "warm for 15 minutes rings" becomes "warm for 30 minutes rings", and there is a new one with the real curve of this morning, "turning wheels is quiet". I keep that curve in the repository as a small file. It is better than anything I could invent.`,
      },
      {
        user: `Done, tests are green, new rule is live since 11:30. How do I win Marek back?`,
        agent: `**Show him one picture: the three hills of the past days and the ramp of a real failure in the same drawing.** He repairs chillers. He will see within a second that these are different things.

What I would say to him, in this order:

1. "You were right, the three alarms were nonsense." No explanation before this sentence.
2. "We changed the rule this morning. With the new one none of the three would have rung."
3. "In a real failure it now calls 12 minutes earlier than before."
4. "If it rings for nothing again, tell me the time. I will look at it the same day."

Trust in an alarm is lost with the false ones and it only returns with time. I would count openly: the Monday message gets a line "Alarms last week: 0, false: 0". When there is a zero for three weeks, nobody discusses it any longer.

To make the count honest, somebody has to say whether an alarm was real. So the answer gets a second word: "ok" as before, and "false" if there was nothing. Both make the system quiet, and "false" is also written to the table. That is ten lines, and I will prepare them.

There is something else I would change for Marek. At present he gets his message 10 minutes after yours, also during the day, when he is often standing in the cellar himself with the door open. During working hours, from 7 to 17 on weekdays, the first message could say "Door open for 25 min" more clearly at the beginning. He would then know at once that it is about him and not about the chiller.

I assume that nobody has muted the number yet. Please check it on both phones today. A muted alarm is worse than none, because everybody believes that it is there.`,
      },
      {
        user: `He liked the picture. He also said: at night he should be first, not me, he lives four minutes away and I need half an hour.`,
        agent: `**Then from 22:00 to 6:00 Marek is first, you follow after 10 minutes, and Juno after 25.** During the day the order stays as it was: you, Marek, Juno.

He is right, and it is a better criterion than the one we had. The first message should go to the person who can be there soonest. How fast somebody answers is less important than how fast somebody stands in front of the chiller.

In \`people.json\` it looks like this:

\`\`\`json
{
  "night": { "from": "22:00", "to": "06:00", "order": ["marek", "ines", "juno"] },
  "day": { "order": ["ines", "marek", "juno"] },
  "wait_min": [0, 10, 25]
}
\`\`\`

Two details I decided:

- **The hours are in local time,** unlike everything else in the system. A night is a matter of people and not of data. On 25 October the clocks change, and the night then simply lasts an hour longer.
- **The order is fixed at the first message.** If an alarm starts at 5:55, Marek is the first and the sequence continues in the night order, even though the day begins at 6:00. Otherwise somebody could be skipped in the middle.

Juno is also close by, since she lives next door. But she is an apprentice and should not be the one who is woken first. If you agree I will leave her in third place at all hours.

One request to Marek: if he goes on holiday, he should tell you beforehand, so that his name is taken out. An absent first person costs us 10 minutes at night. I will add a command for this, \`rindwatch-away marek 2026-12-20 2027-01-03\`, and he comes back by himself on the last day.`,
      },
      {
        user: `Yes to the away command, he forgets such things. And the Monday message with the alarm count, can you write that too?`,
        agent: `**One message, 4 lines, below 160 characters so that it fits into a single text message.** Here is what you will read next Monday if all goes well:

\`\`\`
Rindwatch alive. 7 of 7 nodes heard.
Warmest: cellar 2, 12.9
Alarms last week: 0, false: 0
Lowest battery: 4.03 V, node 5
\`\`\`

And the part that builds it:

\`\`\`python
def monday_message(db, now):
    week = now - 7 * 86400
    heard = {r[0] for r in db.execute(
        "SELECT DISTINCT node_id FROM reading WHERE at >= ?", (now - 1200,))}
    nodes = {r[0] for r in db.execute("SELECT id FROM node WHERE id <> 8")}
    cellar, warmest = db.execute(
        """SELECT n.cellar, MAX(r.temp_c) FROM reading r JOIN node n ON n.id = r.node_id
            WHERE r.at >= ? AND n.place = 'corner'""", (week,)).fetchone()
    alarms, false = db.execute(
        "SELECT COUNT(*), COALESCE(SUM(answer = 'false'), 0) FROM alarm WHERE at >= ?",
        (week,)).fetchone()
    node, volts = db.execute(
        "SELECT node_id, MIN(battery_v) FROM reading WHERE at >= ?", (now - 86400,)).fetchone()
    missing = sorted(nodes - heard)
    lines = [
        f"Rindwatch alive. {len(nodes) - len(missing)} of {len(nodes)} nodes heard."
        + (f" Missing: {', '.join(map(str, missing))}" if missing else ""),
        f"Warmest: cellar {cellar}, {warmest:.1f}",
        f"Alarms last week: {alarms}, false: {false}",
        f"Lowest battery: {volts:.2f} V, node {node}",
    ]
    return "\\n".join(lines)
\`\`\`

Three remarks about it:

- **Only the corner counts** for "warmest", for the same reason as with the alarms. The outlet shows the defrosting and would put 15 degrees into every Monday.
- **SQLite has a special habit** that I use here on purpose: if a query contains a single \`MAX\` or \`MIN\`, the other columns come from the same row. In another database this would be an error or a random value. I have put a comment beside it.
- **Node 8 is left out,** since the spare lies in a drawer. If it moves into a cellar one day, this line has to change.

The command for absences writes a name with two dates into a small table, and the order of the messages skips whoever is away. If all three were away at once it refuses and says so. I assumed that at least one person has to be there at any time.`,
      },
      {
        user: `Yes, keep Juno third. How is the battery looking after two weeks?`,
        agent: `**4.08 volts on average, down from 4.17. It is on course for more than a year, with one exception: node 5.**

| Node | Place | 21 Sept. | Today | Repeats per day |
| --- | --- | --- | --- | --- |
| 1 | Cellar 1, outlet | 4.17 | 4.09 | 4 |
| 2 | Cellar 1, corner | 4.18 | 4.10 | 3 |
| 3 | Cellar 2, outlet | 4.17 | 4.08 | 19 |
| 4 | Cellar 2, corner | 4.16 | 4.08 | 22 |
| 5 | Cellar 3, outlet | 4.17 | 4.03 | 148 |
| 6 | Cellar 3, corner | 4.17 | 4.07 | 61 |
| 7 | outside | 4.18 | 4.10 | 2 |

The voltage of these cells does not fall in a straight line. It drops quickly at first, stays flat for a long time, and falls steeply at the end. So the first two weeks always look worse than the rest of the year. I would not read more from it than "nobody is far off".

Node 5 is different for a reason we know. It is in the vault, repeats its messages most often, and carries the door switch. It has not yet received the longer listening time from last week, if I read the repeats correctly. Please update nodes 5 and 6 first, the others can wait until somebody is there anyway. After that the repeats should fall below 20 per day.

If they do not, I would move the antenna of node 5 by about 20 centimetres. At this frequency a wave is 35 centimetres long, and a hand's width can decide between a good and a bad spot. That sounds like superstition, but it is physics.

The warning remains at 3.4 volts and the change of all batteries remains in July. If node 5 goes on like this it would reach the warning in about ten months. That is still after July, so there is no reason for a special trip.`,
      },
    ],
  },
  {
    id: 'rindwatch-10',
    date: '2026-10-09',
    title: 'How honest is the humidity',
    exchanges: [
      {
        user: `Today humidity. The corner in cellar 3 says 97 percent and the outlet 93, and my old hair hygrometer says 90. Who is lying?`,
        agent: `**Probably all three, by 2 to 5 percent each. A test with two salts for 36 euros will tell us by how much.** With that kit we stand at 628 euros in total.

Why no one can be believed at the moment: near saturation humidity is hard to measure. A sensor that is off by 0.3 degrees in temperature is already wrong by about 2 percent in humidity. A hair hygrometer drifts by several percent a year when nobody regenerates it. And the air at the outlet really is drier than in the corner, because the coil takes water out of it. So a part of the 4 percent between your two nodes is genuine.

The salt test uses a fact of nature: the air above a wet paste of salt and water in a closed box settles at a fixed humidity.

| Salt | Humidity at 20 degrees |
| --- | --- |
| Sodium chloride, pure kitchen salt without additives | 75.5 percent |
| Potassium chloride | 85.1 percent |

How to do it:

1. Two spoons of salt with a few drops of water in a small dish. It must look like wet sand and not like soup.
2. The dish and the sensors go into a tight freezer box. Your hygrometer goes in too.
3. Leave it in the office at a constant temperature for 12 hours. Do not open it.
4. Read the values, change the salt, and wait for another 12 hours.

Then we know for every sensor how far it is off at two points, and the line through both gives us the correction near 90 percent. A higher point at 97 percent exists too, with potassium sulphate, but it needs days to settle and I think two points are enough.

The kit also contains a certified thermometer. Use it to check the temperatures at the same time, so that the box has to be closed only once.`,
      },
      {
        user: `We did three nodes over the last two nights. Node 5 reads 78.6 on the first salt and 88.2 on the second. Node 6 reads 76.0 and 85.7. Hygrometer 71 and 80.`,
        agent: `**Node 5 reads 3.1 percent too high, node 6 only 0.5 to 0.6. Your hygrometer reads about 5 too low.**

| Device | At 75.5 | At 85.1 | Off by | Correction |
| --- | --- | --- | --- | --- |
| Node 5 | 78.6 | 88.2 | plus 3.1 and plus 3.1 | minus 3.1 |
| Node 6 | 76.0 | 85.7 | plus 0.5 and plus 0.6 | minus 0.6 |
| Hair hygrometer | 71 | 80 | minus 4.5 and minus 5.1 | plus 5 |

So the real values from this morning's question are: outlet of cellar 3 at 93 minus 3.1, about 90 percent, and the corner at 97 minus 0.6, about 96 percent. Your hygrometer, which said 90, should have said 95. It hangs in the corner, so it agrees with node 6 to within one percent. Nobody was lying, everybody only had an accent.

The difference between outlet and corner in the vault is therefore 6 percent and not 4. That is a lot. It fits a room where the air hardly moves in the far corner. I would keep an eye on the wheels at the back, since at 96 percent the wrong moulds feel at home as well.

The corrections do not belong into the node. They go into the table, one value per node, and are applied when reading:

\`\`\`sql
ALTER TABLE node ADD COLUMN humidity_offset REAL NOT NULL DEFAULT 0;
UPDATE node SET humidity_offset = -3.1 WHERE id = 5;
UPDATE node SET humidity_offset = -0.6 WHERE id = 6;
\`\`\`

The raw values stay untouched. If we test again in a year and find a different error, we can still recalculate the past. I assume that you do the remaining nodes one after the other in the coming weeks. For the board meeting these are not needed.`,
      },
      {
        user: `96 percent in the vault corner worries me. Juno found grey fuzz on some wheels at the back last week. What can we do about it without big money?`,
        agent: `**Move the air: a small fan at the lowest speed for 10 minutes every hour, 0 euros if one of the old computer fans in your workshop still turns.** The goal is to bring the corner from 96 to about 93 percent, and the difference between corner and outlet from 6 to below 4.

The reason it is so damp in the corner is not that too much water enters the room. The outlet at 90 shows that the chiller takes out enough. The air at the back simply does not take part. It lies between the last shelf and the stone, picks up moisture from the wheels, and nobody carries it away.

What I would do, in this order, and only one thing at a time so that we can see what helps:

1. **Shelves away from the wall, today.** A gap of 15 centimetres between the last shelf and the stone. That costs an hour with two people and often achieves half of it.
2. **Wait for three days** and look at the curve of node 6. Humidity in stone rooms reacts slowly. Judging it after a day would only measure the weather.
3. **Then the fan,** on the floor, blowing along the wall and not at the wheels. Air that hits the rind directly dries it out on one side and it cracks. You should feel nothing on the back of your hand at the height of the wheels.

What I advise against:

- **Setting the chiller colder** so that it takes out more water. The vault is at 10 degrees for good reasons, and the outlet would freeze up sooner.
- **A dehumidifier.** It warms the room, costs 200 euros or more, and in a vault it works against the walls, which contain more water than it could ever carry away.

The wheels with the grey fuzz: brush them dry, put them at the front near the outlet, and mark them with a strip of tape and the date. Then we can see in two weeks if it comes back. That is a question for your master and not for a sensor, so please let him look at it as well.

I assume that the fuzz was only at the very back. If it is also on wheels near the door, then it is not the humidity and this advice is wrong.`,
      },
      {
        user: `Then why not let the system control the humidifier in cellar 1 while we're at it? It has a remote contact.`,
        agent: `**I would leave it: the gain is perhaps an hour of work a month, and the possible damage is a whole cellar.** So no control in this project, only watching.

The reason is the kind of mistake. If a system that watches makes an error, a phone rings for nothing or, in bad luck, does not ring. If a system that acts makes an error, water runs. A humidifier that stays on because a sensor has failed brings cellar 1 to 100 percent in a night, and 620 young wheels are wet. The rind cannot be repaired afterwards.

To do it properly we would need: a second sensor that has to agree, a longest running time in hardware, a float switch, a switch for manual operation, and a rule for every combination of failures. That is a project of its own, and as you know the most important week for this one begins now.

What we can do at no risk and with the same data is to **tell you when it is worth switching the humidifier on**. In the Monday message:

- cellar 1 below 88 percent for more than 6 hours: "Cellar 1 is dry, average 86 percent since Saturday"
- cellar 3 above 96 percent for more than 24 hours: "Vault corner is very damp, check the wheels at the back"

These are remarks and not alarms. Nobody is woken because of humidity, we decided that on the first day, and I still think it is right.

I have noted the idea as "dropped for now, only with separate safety hardware", so that the reasoning is still there if somebody brings it up in a year. If you want to follow it up, do it in spring, when the cellars are emptier and an error costs less.`,
      },
      {
        user: `Fair enough. By the way the price for the old wheels from cellar 3 is 26 euros a kilo, I promised to look it up. Does that change anything?`,
        agent: `**Yes: cellar 3 is worth 52,416 euros and not 38,304. All three cellars together hold 217,602 euros.**

| Cellar | Wheels | Weight | Price per kilo | Value |
| --- | --- | --- | --- | --- |
| 1, young wheels | 620 | 2,604 kg | 19 euros | 49,476 euros |
| 2, main | 1,450 | 6,090 kg | 19 euros | 115,710 euros |
| 3, stone vault | 480 | 2,016 kg | 26 euros | 52,416 euros |
| **Together** | **2,550** | **10,710 kg** | | **217,602 euros** |

What changes for us:

- **The order of the rooms stays.** Cellar 2 still holds more than half of the value and has a chiller that has already failed once.
- **The vault moves up to second place,** ahead of cellar 1. A single wheel there is worth 109 euros, compared with 80 euros in the others.
- **For the board** this is the better figure. We have spent 628 euros to watch over 217,602 euros of cheese, and that is 0.3 percent. The loss in August alone was 27 times what the whole system has cost so far.

And one thing which it does not change: the figure for August stays at 17,077 euros. The 214 wheels came from cellar 2 and were calculated at 19 euros a kilo, which was correct.

I have used the number of wheels from 7 September. They will not be exact any more, since wheels are sold and new ones come in. For the report I would write "more than 200,000 euros", which is true in every week of the year and does not have to be defended in the meeting.`,
      },
      {
        user: `Good. What is left before the 22nd?`,
        agent: `**Four things in 13 days, about 9 hours of work, and then hands off from the 19th.**

| What | When | Effort |
| --- | --- | --- |
| The page with the current state, for you and the board | Tuesday 13 October | 3 hours |
| The report for the board | Tuesday 13 October | 1 hour |
| Connect the backup power and practise a real power cut | Friday 16 October | 2 hours |
| Card with instructions at the cellar door | Friday 16 October | 1 hour |
| Reserve for whatever breaks | in between | 2 hours |

From Monday 19 October nothing is changed any more. No updates, no "only this small thing". The system then runs for three days in exactly the state that you show on Thursday. If the Monday message on the 19th arrives and says seven nodes, you can go into the meeting with a calm mind.

What I deliberately leave out, and it can come later in peace:

- the salt test for the other four nodes
- a comparison between years, since we have no year yet
- anything about control, as discussed
- a nicer look for the text messages

What worries me most is the backup power. It has been lying in its box since it arrived, and it is the only part of the chain that has never been tried. The page is a matter of taste, but the power cut is a matter of truth. If Friday does not work out, please find another day, and rather leave out the page.

For Tuesday I need one thing from you: what the board really wants to know. My assumption is that it will be three questions. Is it safe now, what did it cost, and what happens when something breaks at Christmas.`,
      },
    ],
  },
  {
    id: 'rindwatch-11',
    date: '2026-10-13',
    title: 'The page and the report',
    exchanges: [
      {
        user: `Board things today. You guessed the three questions right. Odile, who chairs the board, can't tell red from green, so no red and green on anything she will see. And when you write something for the board: at most five sentences, money first, kilos instead of wheels, and no technical words.`,
        agent: `**Noted, and it applies from now on to everything for the board:** at most five sentences, money first, kilos and not wheels, no technical words, and never red against green.

For the page I use **blue for "good" and orange for "look here"**. People with a red and green weakness can tell these two apart easily. In addition each state also gets a word and a shape, so that the page still works on a black and white printout: a filled circle and "in order", or a triangle and "too warm since 9:10".

What the page shows, from top to bottom:

1. **One sentence in large letters:** "All three cellars are in order." Or: "Cellar 2 is too warm since 9:10. Marek knows."
2. **Three fields, one for each cellar:** the temperature now, the target, the lowest and highest value in the last 24 hours, and the door open or closed.
3. **One curve per cellar for the last seven days,** with the permitted range as a pale band behind it. No legend is needed if the band carries the word "permitted".
4. **Quite small at the bottom:** last reading 3 minutes ago, lowest battery, sign of life.

What it does not show: humidity, signal strength, counters, node numbers. That is for the two of us and will get its own page under \`/workshop\`.

It is one HTML file that the program writes anew every 5 minutes, without a server program that could fall over. If the page is older than 15 minutes, a small script in it replaces the big sentence with "This page is out of date". A page that calmly shows yesterday's good values would be the worst thing we could hang on a wall.`,
      },
      {
        user: `Lovely. Where does the page hang?`,
        agent: `**On the old tablet in the entrance, for 0 euros, fixed beside the door to cellar 1.** You mentioned a drawer full of old devices, and for one page that hardly moves any tablet of the last ten years will do.

What to look out for:

- **Always on, but with the battery at half.** A tablet that is charged to 100 percent for months swells up at some point. Many have a setting "protect battery" that stops at 80 or 85 percent. If yours has none, a timer switch that charges two hours a day does the same job.
- **Only inside the house.** The page is served in the office network, and nobody on the internet can open it. If you want to look from home, use the tunnel you already have for the office files.
- **Kiosk mode,** so that nobody lands in the settings with wet hands.
- **Large letters.** The big sentence is 64 pixels high and can be read from four metres. I took that as the distance from the entrance door to the wall.

On the board day the meeting is upstairs, I suppose, so take the tablet with you. It works anywhere the office network reaches. As a reserve print the page once on the same morning. If the network has a bad moment, a sheet of paper with real numbers from today is better than an excuse.

I would show a real alarm in the meeting and not only the page. Take node 8, the spare, hold it in your hand, and let the phone ring. With the 30 minute rule that takes too long for a meeting, therefore the spare gets its own setting for that day: 1 minute. It is entered as "demo" and not as a cellar, so that the real rooms are not touched.`,
      },
      {
        user: `Great idea with the ringing phone. Now write the report for the board please.`,
        agent: `**Five sentences, 82 words:**

> In August we lost 17,077 euros because a chiller failed on a Friday and nobody noticed until Monday. For 628 euros, about a third of the 1,800 euros you approved, all three cellars are now watched day and night. They hold more than 10,000 kilos of cheese worth over 200,000 euros. If a cellar gets too warm, one of us is called within an hour and a half, even at night and even without internet. Running it costs 5 euros a month.

How it answers the three questions: the money comes first, with the loss and the cost side by side. "Is it safe" is answered by the hour and a half. "What happens at Christmas" is answered by "one of us is called, even at night".

What I left out on purpose:

- **The remaining 1,172 euros.** If somebody asks, the answer is: we do not need them at present, and I would like to keep 300 for spare parts. I would not offer it in the text, or the meeting will turn into a discussion about what to do with the rest.
- **The three false alarms.** They have been solved, but if you are asked whether it ever rang for nothing, say yes at once: three times, in early October, always with the door open, and not since the change.
- **The word "sensor".** It is not needed to understand it.

The hour and a half is calculated carefully: 85 minutes from the failure to the first message in cellar 2. In the vault it takes longer, because the stone keeps the cold, but there the cheese also has more time.`,
      },
      {
        user: `While you're at it: the workshop page for the two of us, what goes on that one?`,
        agent: `**Six numbers per node and three curves, all on one screen, with everything the board does not want to see.** Here the rule about technical words does not apply, but blue and orange stay, since Odile might look over your shoulder.

| Column | Meaning | Orange from |
| --- | --- | --- |
| Last heard | minutes since the last reading | 12 minutes |
| Temperature | now, and difference from the target | 1.5 above the target |
| Humidity | corrected with the value of the node | below 88 or above 96 |
| Signal | dBm, average of the last day | below minus 115 |
| Repeats | messages sent twice in the last day | 50 |
| Battery | volts, and change in 30 days | 3.6 volts |

The curves, all for 7 days: corner minus outlet for each cellar, which is our early sign of a weak fan. Then the repeats per day of nodes 5 and 6. And the number of readings per hour, which should be 12 for each node. Dips in this last curve show faults of the radio more clearly than any log.

\`\`\`sql
CREATE VIEW workshop AS
SELECT n.id, n.cellar, n.place,
       (strftime('%s','now') - MAX(r.at)) / 60 AS minutes_ago,
       ROUND(AVG(r.humidity) + n.humidity_offset, 1) AS humidity,
       ROUND(MIN(r.battery_v), 2) AS battery_v,
       COUNT(*) AS readings_today
  FROM node n
  LEFT JOIN reading r ON r.node_id = n.id AND r.at >= strftime('%s','now') - 86400
 GROUP BY n.id;
\`\`\`

I set the orange for the battery at 3.6 volts although the warning comes at 3.4. The page should show it earlier than the message, so that you can put it on the list without anybody being called.

The address is \`/workshop\`, in the office network only, and there is no link to it on the board page. Somebody who finds it by chance sees numbers and cannot change anything. There are no buttons on it at all. Everything that changes something remains a command on the machine, because a button on a tablet beside a cellar door will sooner or later be pressed by an elbow.

I took it that you look at this page perhaps once a week. If you notice that you open it every day, then something is missing from the Monday message and we should add it there.`,
      },
      {
        user: `Perfect, that goes to Odile as it is. Can the page also show how much cheese was saved?`,
        agent: `**I would not do it: the honest figure today is 0 euros, because nothing has failed since the system went live.** I would rather show that than an invented number.

A counter "cheese saved" always needs a story about what would have happened otherwise. In a real failure at 2 in the morning somebody would perhaps have noticed at 6 anyway. Then we have saved four hours and no cheese. Such numbers grow in every report, and at some point somebody on the board asks how it was calculated. After that they do not believe the other numbers either.

What says the same thing and is true:

- **"Watched without a gap for 22 days."** This is a number that grows by itself, and it starts again at zero when there is a gap of more than an hour. It keeps us honest too.
- **"Last alarm: 6 October, door open."** Everybody can check this with Marek.
- **"Time from the failure to the first call: 85 minutes. In August: 58 hours."** That is the comparison I would use. It needs no assumption, both values are measured or calculated from measurements.

I put the third one on the page under the curves, in one line. It fits the board better than any counter in euros.

And when it really happens one day, write down that night: the time, the temperature, who came, what was done, how the wheels were afterwards. One real story, well recorded, convinces the next board more than a year of zeros on a screen.

I have counted the gap free days from 21 September. The night of the outage does not count as a gap, since all the readings arrived later.`,
      },
      {
        user: `You're right, no invented numbers. Page is up on the tablet and looks good. Friday the power cut then?`,
        agent: `**Yes, Friday 16 October at 10:00, and please plan 90 minutes.** Not earlier, because on Fridays the wheels are turned until about 9:30 and I want the doors closed.

What we need:

- Marek at the main switch, you in the office, Juno with a watch and a sheet of paper
- the backup power connected since the evening before, so that its battery is full
- the certified thermometer in the corner of cellar 2 as a second opinion

The plan, minute by minute:

| Minute | What | What must happen |
| --- | --- | --- |
| 0 | Marek switches off the main switch | Backup power beeps, the mini computer goes on running |
| 3 | nothing | Text message "Power cut" to you and Marek |
| 10 | look at the page | It must still be up to date |
| 20 | nothing | Every node has been heard at least twice since the cut |
| 30 | look at the battery state | More than 20 percent |
| about 40 | wait for it | Message "I am switching off", then orderly shutdown |
| 45 | Marek switches on again | Everything starts by itself, message "Power is back" |
| 60 | check | Seven nodes heard, no gap in the table except the minutes when it was off |

The cellars lose about 0.8 degrees in 45 minutes, so no wheel is at risk. If cellar 2 goes above 13.5, Marek ends the test at once.

Nobody should "help" the system during the test. If something does not start by itself, that is the result we are looking for, and a button pressed out of politeness would hide it. Write everything down with the time, including things that seem unimportant. I assume that nothing else in the building minds being without power for 45 minutes. Please ask in the dairy whether the milk tank is on the same switch.`,
      },
    ],
  },
  {
    id: 'rindwatch-12',
    date: '2026-10-16',
    title: 'The power cut',
    exchanges: [
      {
        user: `Power cut done! Milk tank is on another switch, good that we asked. Results: message after 3 minutes came, but the page on the tablet froze immediately, and the mini computer lasted 52 minutes, not 40. "Power is back" message never came.`,
        agent: `**Two of four worked, two faults found: that was worth the 90 minutes.**

| Check | Result |
| --- | --- |
| Message "Power cut" after 3 minutes | good |
| Running time | 52 minutes, 12 more than calculated |
| Page on the tablet | frozen at once |
| Message "Power is back" | never came |

**The frozen page and the longer running time have the same cause, I think: the router was not on the backup power.** Without the router there is no office network, so the tablet cannot reach the page. And without the router's 9 watts the battery lasts longer. 25 watt hours at 26 watts would give 58 minutes, at 35 watts 43. 52 is between them, and nearer to the case without the router. Please look at which socket it is plugged into. These devices often have two kinds of sockets, some with battery and some only with protection against voltage peaks.

**The missing message** I suspect in the order at the start. When the machine boots, \`nut\` reports "power is back" within a few seconds. At that time the stick has not yet found its network, which takes about half a minute. The message is handed to a program that is not running yet, and is lost.

You can check it in the log: \`journalctl -b -u nut-monitor -u gammu-smsd\`. If the line "online" stands before "smsd started", it is that.

What worked without anybody talking about it: the sensors went on measuring, the machine shut down in order, and it started again by itself. Those are the parts that could have cost us data. The alarm itself was never in danger, because the stick hangs on the mini computer and not on the router.`,
      },
      {
        user: `Router was in the wrong socket, exactly, those with only surge protection. And in the log "online" comes 24 seconds before smsd. How do we fix the second?`,
        agent: `**With a small outbox: messages are first written to the table and sent when the stick is ready. About 25 lines.** That is better than waiting for 30 seconds at the start, because it helps with every other reason for a stick that is not ready as well.

\`\`\`sql
CREATE TABLE outbox (
  id       INTEGER PRIMARY KEY,
  person   TEXT NOT NULL,
  text     TEXT NOT NULL,
  created  INTEGER NOT NULL,
  sent     INTEGER
);
\`\`\`

\`\`\`python
KEEP_TRYING_S = 60 * 60

def send_waiting(db, stick, now):
    rows = db.execute(
        "SELECT id, person, text FROM outbox WHERE sent IS NULL AND created > ? ORDER BY id",
        (now - KEEP_TRYING_S,),
    ).fetchall()
    for id_, person, text in rows:
        if not stick.ready():
            return
        if stick.send(person, text):
            db.execute("UPDATE outbox SET sent = ? WHERE id = ?", (now, id_))
\`\`\`

It is called every 10 seconds. A message is tried for up to an hour and then dropped, because "power cut" from yesterday helps nobody and only frightens people.

The three rules that matter to me here:

- Every message goes through the outbox, alarms too. One way is easier to trust than two.
- The time at which something happened is part of the text, so a late message cannot be misunderstood: "Power is back since 10:47."
- If a message has waited for more than 2 minutes, a line goes into the Monday message, so that we notice a weak stick.

Please repeat only the short part afterwards: main switch off for 10 minutes, on again, with the router in the right socket. Both faults should be gone. If you can still do that today, the plan with "nothing new from Monday" holds.`,
      },
      {
        user: `Repeated it: page stayed alive on the tablet, and "Power is back since 14:32" came 40 seconds after the start. Both fixed!`,
        agent: `**4 of 4. The chain is now complete, and every link in it has been tried for real at least once.**

What has been tested on site, with dates:

| What | When | Result |
| --- | --- | --- |
| Warming speed of cellar 2 | 22 September | 1.1 degrees per hour |
| Alarm through three phones | 24 September | good |
| Alarm without internet | 2 October | good |
| Watcher outside reports a silent building | 2 October | good |
| New rule quiet while wheels are turned | since 6 October | no false alarm, also not this morning |
| Power cut | 16 October | two faults found, fixed, repeated |

With the router in the right socket the running time will be nearer to 43 minutes than to 52. I will correct the text of the message accordingly: "The system runs for about 40 more minutes." We promise the smaller number.

For the logbook: "16 October, router moved to the battery socket, outbox for messages added." And please put a strip of tape on the socket with the word "router". In half a year somebody will clean the office and plug everything back in by colour.

One item is left on the list, the card at the cellar door. Then it is finished, and from Monday nobody touches anything until the meeting is over. If you have the energy, let us write it now, as long as this morning is fresh in your mind. Juno should be the one who reads it first, because she is the person who will need it most urgently and who knows the least about chillers.`,
      },
      {
        user: `Yes, the card. One page, for Juno, at 3 in the morning, half asleep. It goes on the door of cellar 2.`,
        agent: `**Five steps, large letters, no explanations:**

> **THE PHONE RANG. WHAT NOW?**
>
> **1. Read the message.** Which cellar? Go there. Take the torch, it hangs beside this card.
>
> **2. Is the cellar door open?** Close it. Send "ok". Look again in 20 minutes. If it is getting cooler, go to bed.
>
> **3. Is there light in the corridor?**
> No light: power cut. Do not touch anything. Call Marek.
> Light is on: go to step 4.
>
> **4. Is the chiller running?** Put your hand in front of the grille. You must feel cold air.
> No air: press the grey button on the wall box once. Wait for two minutes.
> Still no air: call Marek. Then call Ines.
>
> **5. If nobody answers:** open both night vents in the corridor. Do not move any wheels. Keep calling, every 10 minutes.
>
> You cannot do anything wrong by calling. The cheese has several hours, there is no need to run.

Why it is built this way: at 3 in the morning a person can make one decision at a time, so each step has one question. The most common harmless case, the door, comes first. The sentence at the end is for Juno, because an apprentice will otherwise wait for a quarter of an hour before daring to wake somebody.

What you still have to add by hand: the telephone numbers of Marek and yourself, as large as the heading. Print it on yellow paper and put it in a plastic sleeve, since the corridor is damp.

I took it that the button on the wall box is the grey one, from what Marek wrote about cellar 2. Let him check that before the card is hung up, and let Juno walk through the five steps once in daylight, with nobody helping her.`,
      },
    ],
  },
]
