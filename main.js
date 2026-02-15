import Matter from 'matter-js';

const { Engine, Render, Runner, Bodies, Composite, Body, Vector, Events } = Matter;

// Configuration & State
const config = {
    background: '#1a0b2e',
    spawnShapes: {
        circle: (x, y, r) => [Bodies.circle(x, y, r, { frictionAir: 0, restitution: 0.6, density: 0.001 * r })],
        square: (x, y, s) => [Bodies.rectangle(x, y, s * 2, s * 2, { frictionAir: 0, restitution: 0.6, density: 0.001 * s })],
        triangle: (x, y, s) => [Bodies.polygon(x, y, 3, s * 1.5, { frictionAir: 0, restitution: 0.6, density: 0.001 * s })],
        planet: (x, y) => {
            const dots = [];
            const count = 60;
            const dotSize = 30;
            for (let i = 0; i < count; i++) {
                const angle = Math.random() * Math.PI * 2;
                const dist = Math.sqrt(Math.random()) * dotSize * 4;
                dots.push(Bodies.circle(x + Math.cos(angle) * dist, y + Math.sin(angle) * dist, dotSize, { 
                    frictionAir: 0, friction: 0.1, restitution: 0.4, density: 0.05 
                }));
            }
            return dots;
        },
        moon: (x, y) => {
            const dots = [];
            const count = 10;
            const dotSize = 25;
            for (let i = 0; i < count; i++) {
                const angle = Math.random() * Math.PI * 2;
                const dist = Math.sqrt(Math.random()) * dotSize * 2;
                dots.push(Bodies.circle(x + Math.cos(angle) * dist, y + Math.sin(angle) * dist, dotSize, { 
                    frictionAir: 0, friction: 0.1, restitution: 0.4, density: 0.05 
                }));
            }
            return dots;
        },
        realisticPlanet: (x, y) => {
            const dots = [];
            const dotSize = 15;
            const addLayer = (count, radiusMin, radiusMax, color, density) => {
                for (let i = 0; i < count; i++) {
                    const angle = Math.random() * Math.PI * 2;
                    const dist = radiusMin + Math.sqrt(Math.random()) * (radiusMax - radiusMin);
                    const body = Bodies.circle(x + Math.cos(angle) * dist, y + Math.sin(angle) * dist, dotSize, {
                        frictionAir: 0, friction: 0.3, restitution: 0.2, density: density,
                        label: 'realisticPlanetPart'
                    });
                    body.render.fillStyle = color;
                    body.originalColor = color;
                    body.isRealisticPlanetPart = true;
                    dots.push(body);
                }
            };
            // Inner Core (Yellow)
            addLayer(8, 0, 20, '#fff200', 0.2);
            // Outer Core (Orange)
            addLayer(12, 20, 45, '#ff9100', 0.15);
            // Mantle (Brown Layers)
            addLayer(20, 45, 80, '#795548', 0.1);
            addLayer(25, 80, 110, '#5d4037', 0.1);
            // Surface (Rock/Brown)
            addLayer(30, 110, 130, '#4e342e', 0.12);
            return dots;
        },
        sun: (x, y) => {
            const dots = [];
            const count = 60;
            const dotSize = 100;
            for (let i = 0; i < count; i++) {
                const angle = Math.random() * Math.PI * 2;
                const dist = Math.sqrt(Math.random()) * dotSize * 3;
                const body = Bodies.circle(x + Math.cos(angle) * dist, y + Math.sin(angle) * dist, dotSize, { 
                    frictionAir: 0, friction: 0.1, restitution: 0.1, density: 0.5,
                    label: 'sunPart'
                });
                body.render.fillStyle = '#ffcc00';
                body.render.shadowBlur = 50;
                body.render.shadowColor = '#ffae00';
                body.isSun = true;
                dots.push(body);
            }
            return dots;
        }
    }
};

let currentShape = 'circle';
let spawnSize = 20;
let gConstant = 1;
let orbitMode = false;
let zoomLevel = 1;
let cameraOffset = { x: 0, y: 0 };
let mouseWorldPos = { x: 0, y: 0 };
let dragStartPos = null;
let isRightClickPanning = false;

// Audio Context Setup
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
const sounds = {};

async function loadSound(name, url) {
    try {
        const response = await fetch(url);
        const arrayBuffer = await response.arrayBuffer();
        sounds[name] = await audioCtx.decodeAudioData(arrayBuffer);
    } catch (e) {
        console.error("Failed to load sound:", name, e);
    }
}

function playSound(name, volume = 0.5, loop = false) {
    if (!sounds[name] || audioCtx.state === 'suspended') return;
    const source = audioCtx.createBufferSource();
    source.buffer = sounds[name];
    const gainNode = audioCtx.createGain();
    gainNode.gain.value = volume;
    source.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    source.loop = loop;
    source.start(0);
    return source;
}

// Initialization
const canvas = document.getElementById('sim-canvas');
const engine = Engine.create({ gravity: { x: 0, y: 0 } });
const render = Render.create({
    canvas: canvas,
    engine: engine,
    options: {
        width: window.innerWidth,
        height: window.innerHeight,
        wireframes: false,
        background: 'transparent',
        pixelRatio: window.devicePixelRatio,
        hasBounds: true
    }
});

const runner = Runner.create();
Runner.run(runner, engine);
Render.run(render);

// Gravity Logic
Events.on(engine, 'beforeUpdate', () => {
    const bodies = Composite.allBodies(engine.world);
    const G = gConstant * 0.005; // Scaling factor for G
    const sunParts = bodies.filter(b => b.isSun);

    for (let i = 0; i < bodies.length; i++) {
        const bA = bodies[i];
        
        // Handle Particle Decays
        if (bA.isSand) {
            bA.sandTicks = (bA.sandTicks || 0) + 1;
            if (bA.sandTicks > 600) { // Cleanup old sand
                Composite.remove(engine.world, bA);
                continue;
            }
        }

        // Handle Plasma State Decay
        if (bA.plasmaTicks > 0) {
            bA.plasmaTicks--;
            if (bA.plasmaTicks === 0 && !bA.isSun) {
                // Revert to solid properties
                bA.friction = bA.originalFriction || 0.1;
                bA.render.fillStyle = bA.originalColor;
                bA.render.shadowBlur = 0;
            }
        }

        // Sun Interaction Logic (Burning and Evaporation)
        if (!bA.isSun && sunParts.length > 0) {
            let closestSunDistSq = Infinity;
            sunParts.forEach(sunPart => {
                const distSq = Vector.magnitudeSquared(Vector.sub(bA.position, sunPart.position));
                if (distSq < closestSunDistSq) closestSunDistSq = distSq;
            });

            const dist = Math.sqrt(closestSunDistSq);
            if (dist < 150) {
                // Evaporate
                Composite.remove(engine.world, bA);
                continue;
            } else if (dist < 800) {
                // Burn effect
                const intensity = 1 - (dist - 150) / 650;
                const r = Math.floor(255);
                const g = Math.floor(200 * (1 - intensity));
                const b = 0;
                bA.render.fillStyle = `rgb(${r}, ${g}, ${b})`;
                bA.render.shadowBlur = 10 * intensity;
                bA.render.shadowColor = '#ff4500';
            } else if (bA.plasmaTicks <= 0) {
                // Restore if not plasma and not near sun anymore
                bA.render.fillStyle = bA.originalColor;
                bA.render.shadowBlur = 0;
            }
        }

        for (let j = i + 1; j < bodies.length; j++) {
            const bA = bodies[i];
            const bB = bodies[j];
            
            const delta = Vector.sub(bB.position, bA.position);
            const distanceSq = Vector.magnitudeSquared(delta);
            const distance = Math.sqrt(distanceSq);

            if (distance < 5) continue; // Prevent singularity

            const forceMagnitude = G * (bA.mass * bB.mass) / distanceSq;
            const force = Vector.mult(Vector.normalise(delta), forceMagnitude);

            Body.applyForce(bA, bA.position, force);
            Body.applyForce(bB, bB.position, Vector.neg(force));
        }
    }
});

// UI Event Listeners
document.querySelectorAll('.shape-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.shape-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentShape = btn.dataset.shape;
    });
});

const sizeSlider = document.getElementById('size-slider');
const sizeValue = document.getElementById('size-value');
sizeSlider.addEventListener('input', (e) => {
    spawnSize = parseInt(e.target.value);
    sizeValue.textContent = spawnSize;
});

const gSlider = document.getElementById('g-slider');
gSlider.addEventListener('input', (e) => {
    gConstant = parseFloat(e.target.value);
});

const orbitToggle = document.getElementById('orbit-toggle');
orbitToggle.addEventListener('click', () => {
    orbitMode = !orbitMode;
    orbitToggle.classList.toggle('active', orbitMode);
    orbitToggle.textContent = `Orbit Mode: ${orbitMode ? 'ON' : 'OFF'}`;
});

document.getElementById('clear-btn').addEventListener('click', () => {
    Composite.clear(engine.world, false);
});

document.getElementById('reset-cam-btn').addEventListener('click', () => {
    zoomLevel = 1;
    cameraOffset = { x: 0, y: 0 };
    updateView();
});

// Coordinate Transformations
function screenToWorld(x, y) {
    return {
        x: (x - render.options.width / 2) / zoomLevel + cameraOffset.x + render.options.width / 2,
        y: (y - render.options.height / 2) / zoomLevel + cameraOffset.y + render.options.height / 2
    };
}

function updateView() {
    render.bounds.min.x = cameraOffset.x + (render.options.width / 2) * (1 - 1 / zoomLevel);
    render.bounds.max.x = cameraOffset.x + (render.options.width / 2) * (1 + 1 / zoomLevel);
    render.bounds.min.y = cameraOffset.y + (render.options.height / 2) * (1 - 1 / zoomLevel);
    render.bounds.max.y = cameraOffset.y + (render.options.height / 2) * (1 + 1 / zoomLevel);
    updateStars();
}

// Spawning Logic
function getOrbitVelocity(pos) {
    const bodies = Composite.allBodies(engine.world);
    if (bodies.length === 0) return { x: 0, y: 0 };

    let strongestBody = null;
    let maxForce = -1;

    bodies.forEach(body => {
        const distSq = Vector.magnitudeSquared(Vector.sub(body.position, pos));
        if (distSq < 100) return;
        const force = body.mass / distSq;
        if (force > maxForce) {
            maxForce = force;
            strongestBody = body;
        }
    });

    if (!strongestBody) return { x: 0, y: 0 };

    const diff = Vector.sub(pos, strongestBody.position);
    const dist = Vector.magnitude(diff);
    const G = gConstant * 0.005;
    
    // v = sqrt(G * M / r)
    const speed = Math.sqrt((G * strongestBody.mass) / dist);
    
    // Perpendicular vector for orbit
    const orbitVec = Vector.normalise({ x: -diff.y, y: diff.x });
    return Vector.mult(orbitVec, speed);
}

function spawnObject(worldPos, velocity = { x: 0, y: 0 }) {
    if (audioCtx.state === 'suspended') audioCtx.resume();

    // Override velocity if orbit mode is on and no drag velocity was provided
    if (orbitMode && velocity.x === 0 && velocity.y === 0) {
        velocity = getOrbitVelocity(worldPos);
    }
    
    const newBodies = config.spawnShapes[currentShape](worldPos.x, worldPos.y, spawnSize);
    const hue = Math.random() * 360;

    newBodies.forEach(body => {
        Body.setVelocity(body, velocity);
        
        // State for Plasma
        body.plasmaTicks = 0;
        body.originalFriction = body.friction;
        
        // Aesthetic: give random color
        const color = `hsla(${hue}, 70%, 60%, 0.8)`;
        body.render.fillStyle = color;
        body.originalColor = color;
        body.render.strokeStyle = `hsla(${hue}, 70%, 80%, 1)`;
        body.render.lineWidth = 2;
    });

    Composite.add(engine.world, newBodies);
    
    if (Vector.magnitude(velocity) > 0.1) {
        playSound('launch', 0.4);
    } else {
        playSound('click', 0.3);
    }
}

// Update stars based on camera (parallax effect)
function updateStars() {
    const stars = document.getElementById('stars-overlay');
    if (stars) {
        stars.style.backgroundPosition = `${-cameraOffset.x * 0.1}px ${-cameraOffset.y * 0.1}px`;
    }
}

// Collision handling for Plasma effect and Realistic Planet chipping
Events.on(engine, 'collisionStart', (event) => {
    const pairs = event.pairs;
    const plasmaThreshold = 8; 
    const chipThreshold = 4;

    pairs.forEach(pair => {
        const bodyA = pair.bodyA;
        const bodyB = pair.bodyB;

        const relVel = Vector.magnitude(Vector.sub(bodyA.velocity, bodyB.velocity));

        // Plasma logic
        if (relVel > plasmaThreshold) {
            [bodyA, bodyB].forEach(b => {
                b.plasmaTicks = 300;
                b.friction = 0;
                b.frictionStatic = 0;
                b.render.fillStyle = '#ff9100';
                b.render.shadowBlur = 15;
                b.render.shadowColor = '#ff5e00';
            });
        }

        // Realistic Planet Chipping Logic
        if (relVel > chipThreshold) {
            const checkChip = (target, source) => {
                if (target.isRealisticPlanetPart && !source.isSand) {
                    // Spawn sand particles
                    const collisionPoint = pair.collision.supports[0] || target.position;
                    const normal = pair.collision.normal;
                    const sandCount = Math.floor(relVel * 0.5) + 1;
                    
                    const sandParticles = [];
                    for (let i = 0; i < Math.min(sandCount, 5); i++) {
                        const spread = (Math.random() - 0.5) * 0.5;
                        const forceMag = relVel * 0.2;
                        const sand = Bodies.circle(
                            collisionPoint.x + normal.x * 5, 
                            collisionPoint.y + normal.y * 5, 
                            3 + Math.random() * 4, 
                            {
                                frictionAir: 0.005,
                                restitution: 0.1,
                                density: 0.01,
                                label: 'sand'
                            }
                        );
                        sand.isSand = true;
                        sand.render.fillStyle = target.originalColor || '#8d6e63';
                        Body.setVelocity(sand, {
                            x: (normal.x + spread) * forceMag + source.velocity.x * 0.2,
                            y: (normal.y + spread) * forceMag + source.velocity.y * 0.2
                        });
                        sandParticles.push(sand);
                    }
                    Composite.add(engine.world, sandParticles);
                }
            };
            checkChip(bodyA, bodyB);
            checkChip(bodyB, bodyA);
        }
    });
});

// Input Handling
window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'f') {
        spawnObject(mouseWorldPos);
    }
});

canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) { // Left Click
        dragStartPos = { x: e.clientX, y: e.clientY };
    } else if (e.button === 2) { // Right Click
        isRightClickPanning = true;
    }
});

window.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    mouseWorldPos = screenToWorld(screenX, screenY);

    if (isRightClickPanning) {
        cameraOffset.x -= e.movementX / zoomLevel;
        cameraOffset.y -= e.movementY / zoomLevel;
        updateView();
    }
});

window.addEventListener('mouseup', (e) => {
    if (e.button === 0 && dragStartPos) {
        const dragEndPos = { x: e.clientX, y: e.clientY };
        const dx = (dragStartPos.x - dragEndPos.x) / zoomLevel;
        const dy = (dragStartPos.y - dragEndPos.y) / zoomLevel;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        const worldStart = screenToWorld(dragStartPos.x, dragStartPos.y);
        
        if (dist > 10) {
            // Launch mode: Vector from end to start (inverse of drag)
            const velocity = { x: dx * 0.05, y: dy * 0.05 };
            spawnObject(worldStart, velocity);
        } else {
            // Simple click spawn
            spawnObject(worldStart);
        }
        dragStartPos = null;
    }
    if (e.button === 2) {
        isRightClickPanning = false;
    }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const zoomFactor = 1.1;
    if (e.deltaY < 0) {
        zoomLevel *= zoomFactor;
    } else {
        zoomLevel /= zoomFactor;
    }
    // Clamp zoom
    zoomLevel = Math.max(0.01, Math.min(zoomLevel, 10));
    updateView();
}, { passive: false });

// Custom Trajectory Preview Rendering
Events.on(render, 'afterRender', () => {
    const ctx = render.context;

    if (orbitMode && !dragStartPos) {
        const v = getOrbitVelocity(mouseWorldPos);
        if (v.x !== 0 || v.y !== 0) {
            const bodies = Composite.allBodies(engine.world);
            let targetBody = null;
            let maxForce = -1;
            bodies.forEach(b => {
                const dSq = Vector.magnitudeSquared(Vector.sub(b.position, mouseWorldPos));
                const f = b.mass / dSq;
                if (f > maxForce) { maxForce = f; targetBody = b; }
            });

            if (targetBody) {
                const dist = Vector.magnitude(Vector.sub(mouseWorldPos, targetBody.position));
                const screenCenter = {
                    x: (targetBody.position.x - cameraOffset.x - render.options.width / 2) * zoomLevel + render.options.width / 2,
                    y: (targetBody.position.y - cameraOffset.y - render.options.height / 2) * zoomLevel + render.options.height / 2
                };
                
                ctx.beginPath();
                ctx.arc(screenCenter.x, screenCenter.y, dist * zoomLevel, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(76, 175, 80, 0.4)';
                ctx.setLineDash([10, 10]);
                ctx.stroke();
                ctx.setLineDash([]);

                // Draw velocity vector preview
                const startScreen = {
                    x: (mouseWorldPos.x - cameraOffset.x - render.options.width / 2) * zoomLevel + render.options.width / 2,
                    y: (mouseWorldPos.y - cameraOffset.y - render.options.height / 2) * zoomLevel + render.options.height / 2
                };
                ctx.beginPath();
                ctx.moveTo(startScreen.x, startScreen.y);
                ctx.lineTo(startScreen.x + v.x * 20 * zoomLevel, startScreen.y + v.y * 20 * zoomLevel);
                ctx.strokeStyle = '#4caf50';
                ctx.stroke();
            }
        }
    }

    if (!dragStartPos) return;
    const currentMouseScreen = { 
        x: (mouseWorldPos.x - cameraOffset.x - render.options.width / 2) * zoomLevel + render.options.width / 2,
        y: (mouseWorldPos.y - cameraOffset.y - render.options.height / 2) * zoomLevel + render.options.height / 2
    };
    
    // Find screen position of drag start
    const startScreen = {
        x: (screenToWorld(dragStartPos.x, dragStartPos.y).x - cameraOffset.x - render.options.width / 2) * zoomLevel + render.options.width / 2,
        y: (screenToWorld(dragStartPos.x, dragStartPos.y).y - cameraOffset.y - render.options.height / 2) * zoomLevel + render.options.height / 2
    };

    const dx = startScreen.x - currentMouseScreen.x;
    const dy = startScreen.y - currentMouseScreen.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > 10) {
        ctx.beginPath();
        ctx.moveTo(startScreen.x, startScreen.y);
        ctx.lineTo(startScreen.x + dx, startScreen.y + dy);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        
        // Draw an arrowhead or circle at velocity end
        ctx.beginPath();
        ctx.arc(startScreen.x + dx, startScreen.y + dy, 5, 0, Math.PI * 2);
        ctx.fillStyle = 'white';
        ctx.fill();
    }
});

// Resize Handling
window.addEventListener('resize', () => {
    render.options.width = window.innerWidth;
    render.options.height = window.innerHeight;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    updateView();
});

// Initial Load
Promise.all([
    loadSound('click', '/click_sfx.mp3'),
    loadSound('launch', '/launch_sfx.mp3'),
    loadSound('hum', '/background_hum.mp3')
]).then(() => {
    // Hum starts on interaction
    window.addEventListener('mousedown', () => {
        if (!sounds.humStarted) {
            playSound('hum', 0.1, true);
            sounds.humStarted = true;
        }
    }, { once: true });
});

updateView();