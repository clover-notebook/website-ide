#include "chipmunk/chipmunk.h"

static cpSpace *space;
static cpBody *ball, *box;
static cpShape *round_shape, *square;
/* A ball at (0, 100) and a box at (50, 100) over a floor at height 0 */
static void start(void) {
    space = cpSpaceNew();
    cpSpaceSetGravity(space, cpv(0, -100));
    cpShape *floor = cpSpaceAddShape(space, cpSegmentShapeNew(cpSpaceGetStaticBody(space), cpv(-500, 0), cpv(500, 0), 1));
    cpShapeSetFriction(floor, 1);
    cpShapeSetElasticity(floor, 1);
    ball = cpSpaceAddBody(space, cpBodyNew(1, cpMomentForCircle(1, 0, 5, cpvzero)));
    box = cpSpaceAddBody(space, cpBodyNew(2, cpMomentForBox(2, 10, 10)));
    cpBodySetPosition(ball, cpv(0, 100));
    cpBodySetPosition(box, cpv(50, 100));
    round_shape = cpSpaceAddShape(space, cpCircleShapeNew(ball, 5, cpvzero));
    square = cpSpaceAddShape(space, cpBoxShapeNew(box, 10, 10, 0));
    cpShapeSetFriction(square, 1);
    cpShapeSetFriction(round_shape, 1);
}
static void run(double seconds) {
    for (int i = 0; i < seconds * 100; i++) cpSpaceStep(space, 0.01);
}
static void remove_shape(cpBody *body, cpShape *shape, void *data) {
    (void)body, (void)data;
    cpSpaceRemoveShape(space, shape);
    cpShapeFree(shape);
}
static int end(int good) {
    cpBodyEachShape(ball, remove_shape, 0);
    cpBodyEachShape(box, remove_shape, 0);
    cpBodyEachShape(cpSpaceGetStaticBody(space), remove_shape, 0);
    cpSpaceRemoveBody(space, ball);
    cpSpaceRemoveBody(space, box);
    cpBodyFree(ball);
    cpBodyFree(box);
    cpSpaceFree(space);
    return good;
}
static int about(double value, double expected, double error) { return value > expected - error && value < expected + error; }

CHECK("cpSpaceNew, cpSpaceStep, cpSpaceFree, cpSpaceAddBody, cpSpaceAddShape, cpSpaceSetGravity, cpSpaceGetGravity, cpSpaceGetStaticBody") {
    start();
    run(5);
    return end(cpSpaceGetGravity(space).y == -100 && about(cpBodyGetPosition(box).y, 6, 0.3) && about(cpBodyGetPosition(ball).y, 6, 0.3) &&
               about(cpBodyGetPosition(box).x, 50, 0.1));
}
CHECK("cpShapeSetElasticity, cpShapeGetElasticity, cpShapeSetFriction, cpShapeGetFriction") {
    double highest = 0;
    start();
    cpShapeSetElasticity(round_shape, 0.9);
    run(1.5);
    for (int i = 0; i < 100; i++) {
        run(0.01);
        if (cpBodyGetPosition(ball).y > highest) highest = cpBodyGetPosition(ball).y;
    }
    return end(cpShapeGetElasticity(round_shape) == 0.9 && cpShapeGetFriction(square) == 1 && highest > 60 && highest < 95 &&
               cpBodyGetPosition(box).y < 7);
}
CHECK("cpBodySetVelocity, cpBodyGetVelocity, cpBodySetPosition, cpBodyGetPosition, cpBodySetAngle, cpBodyGetAngle, cpBodySetAngularVelocity, cpBodyGetAngularVelocity, cpBodyGetRotation") {
    start();
    cpSpaceSetGravity(space, cpvzero);
    cpBodySetVelocity(ball, cpv(30, 0));
    cpBodySetAngle(box, 1);
    cpBodySetAngularVelocity(box, 2);
    run(1);
    return end(near(cpBodyGetPosition(ball).x, 30) && cpBodyGetVelocity(ball).x == 30 && near(cpBodyGetAngle(box), 3) &&
               cpBodyGetAngularVelocity(box) == 2 && near(cpBodyGetRotation(box).x, cos(3)));
}
CHECK("cpBodyApplyImpulseAtLocalPoint, cpBodyApplyImpulseAtWorldPoint, cpBodyApplyForceAtLocalPoint, cpBodyApplyForceAtWorldPoint, cpBodyKineticEnergy") {
    start();
    cpSpaceSetGravity(space, cpvzero);
    cpBodyApplyImpulseAtLocalPoint(box, cpv(4, 0), cpvzero);
    cpBodyApplyImpulseAtWorldPoint(box, cpv(4, 0), cpBodyGetPosition(box));
    cpBodyApplyForceAtLocalPoint(ball, cpv(0, 50), cpvzero);
    cpBodyApplyForceAtWorldPoint(ball, cpv(0, 50), cpBodyGetPosition(ball));
    run(0.01);
    return end(near(cpBodyGetVelocity(box).x, 4) && near(cpBodyGetVelocity(ball).y, 1) && near(cpBodyKineticEnergy(box), 32));
}
CHECK("cpBodySetMass, cpBodyGetMass, cpBodySetMoment, cpBodyGetMoment, cpBodyGetType, cpBodySetType, cpBodyNewStatic, cpBodyNewKinematic") {
    cpBody *still = cpBodyNewStatic(), *moved = cpBodyNewKinematic(), *body = cpBodyNew(1, 2);
    cpBodySetMass(body, 3);
    cpBodySetMoment(body, 4);
    int good = cpBodyGetMass(body) == 3 && cpBodyGetMoment(body) == 4 && cpBodyGetType(still) == CP_BODY_TYPE_STATIC &&
               cpBodyGetType(moved) == CP_BODY_TYPE_KINEMATIC && cpBodyGetType(body) == CP_BODY_TYPE_DYNAMIC;
    cpBodySetType(body, CP_BODY_TYPE_KINEMATIC);
    good = good && cpBodyGetType(body) == CP_BODY_TYPE_KINEMATIC;
    cpBodyFree(still), cpBodyFree(moved), cpBodyFree(body);
    return good;
}
CHECK("cpBodyLocalToWorld, cpBodyWorldToLocal, cpBodyGetVelocityAtWorldPoint") {
    start();
    cpBodySetAngle(box, CP_PI / 2);
    cpBodySetAngularVelocity(box, 1);
    cpVect out = cpBodyLocalToWorld(box, cpv(10, 0)), in = cpBodyWorldToLocal(box, out);
    return end(near(out.x, 50) && near(out.y, 110) && near(in.x, 10) && near(cpBodyGetVelocityAtWorldPoint(box, out).x, -10));
}
CHECK("cpBodyIsSleeping, cpBodySleep, cpBodyActivate, cpSpaceSetSleepTimeThreshold") {
    start();
    cpSpaceSetSleepTimeThreshold(space, 0.5);
    run(6);
    int asleep = cpBodyIsSleeping(box);
    cpBodyActivate(box);
    int awake = !cpBodyIsSleeping(box);
    cpBodySleep(box);
    return end(asleep && awake && cpBodyIsSleeping(box));
}
CHECK("cpMomentForCircle, cpMomentForBox, cpMomentForSegment, cpMomentForPoly, cpAreaForCircle, cpAreaForPoly, cpCentroidForPoly, cpConvexHull") {
    cpVect corners[] = {{0, 0}, {4, 0}, {2, 1}, {4, 4}, {0, 4}}, hull[5];
    int count = cpConvexHull(5, corners, hull, 0, 0);
    cpVect middle = cpCentroidForPoly(count, hull);
    return count == 4 && near(cpAreaForPoly(count, hull, 0), 16) && near(middle.x, 2) && near(middle.y, 2) &&
           near(cpMomentForCircle(2, 0, 3, cpvzero), 9) && near(cpAreaForCircle(0, 2), 4 * CP_PI) && near(cpMomentForBox(6, 2, 4), 10) &&
           near(cpMomentForPoly(6, count, hull, cpvneg(middle), 0), 16) && near(cpMomentForSegment(12, cpv(-1, 0), cpv(1, 0), 0), 4);
}
CHECK("cpCircleShapeNew, cpCircleShapeGetRadius, cpSegmentShapeNew, cpSegmentShapeGetA, cpPolyShapeNew, cpPolyShapeGetCount, cpPolyShapeGetVert, cpBoxShapeNew, cpShapeGetBody, cpShapeGetBB, cpShapeCacheBB, cpShapeFree") {
    cpBody *body = cpBodyNew(1, 1);
    cpVect corners[] = {{0, 0}, {10, 0}, {0, 10}};
    cpShape *circle = cpCircleShapeNew(body, 7, cpv(1, 2)), *line = cpSegmentShapeNew(body, cpv(1, 2), cpv(3, 4), 1),
            *poly = cpPolyShapeNew(body, 3, corners, cpTransformIdentity, 0);
    cpBB bounds = cpShapeCacheBB(circle);
    int good = cpCircleShapeGetRadius(circle) == 7 && cpSegmentShapeGetA(line).y == 2 && cpPolyShapeGetCount(poly) == 3 &&
               cpPolyShapeGetVert(poly, 0).x + cpPolyShapeGetVert(poly, 1).x + cpPolyShapeGetVert(poly, 2).x == 10 &&
               cpShapeGetBody(poly) == body && bounds.r == 8 && cpShapeGetBB(circle).b == -5;
    cpShapeFree(circle), cpShapeFree(line), cpShapeFree(poly), cpBodyFree(body);
    return good;
}
CHECK("cpShapeSetFilter, cpShapeFilterNew, cpShapeSetSensor") {
    start();
    cpShapeSetFilter(round_shape, cpShapeFilterNew(CP_NO_GROUP, 1, 2)); /* The floor is not in 2. */
    cpShapeSetSensor(square, cpTrue);
    cpShape *shape;
    cpSpacePointQueryNearest(space, cpv(0, 0), 5, CP_SHAPE_FILTER_ALL, 0);
    shape = cpSpacePointQueryNearest(space, cpv(0, 100), 1, cpShapeFilterNew(CP_NO_GROUP, 2, 1), 0);
    run(3);
    return end(shape == round_shape && cpBodyGetPosition(box).y < -50);
}
static int began, separated;
static cpBool begin(cpArbiter *meeting, cpSpace *in, cpDataPointer data) {
    (void)in;
    cpShape *a, *b;
    cpArbiterGetShapes(meeting, &a, &b);
    began += a == round_shape && b == square && data == &began && cpArbiterIsFirstContact(meeting) && cpArbiterGetCount(meeting) == 1 &&
             cpArbiterGetNormal(meeting).x > 0.9;
    return cpTrue;
}
static void separate(cpArbiter *meeting, cpSpace *in, cpDataPointer data) {
    (void)meeting, (void)in, (void)data;
    separated++;
}
CHECK("cpSpaceAddCollisionHandler, cpShapeSetCollisionType, cpArbiterGetShapes, cpArbiterIsFirstContact, cpArbiterGetCount, cpArbiterGetNormal") {
    start();
    began = separated = 0;
    cpSpaceSetGravity(space, cpvzero);
    cpShapeSetCollisionType(round_shape, 1);
    cpShapeSetCollisionType(square, 2);
    cpShapeSetElasticity(round_shape, 1);
    cpShapeSetElasticity(square, 1);
    cpCollisionHandler *handler = cpSpaceAddCollisionHandler(space, 1, 2);
    handler->beginFunc = begin;
    handler->separateFunc = separate;
    handler->userData = &began;
    cpBodySetVelocity(ball, cpv(100, 0));
    run(2);
    /* The heavier box takes most of the movement along. */
    return end(began == 1 && separated == 1 && cpBodyGetVelocity(ball).x < 0 && about(cpBodyGetVelocity(box).x, 200 / 3.0, 3));
}
static void count_shape(cpShape *shape, cpVect point, cpVect normal, cpFloat alpha, void *data) {
    (void)shape, (void)point, (void)normal, (void)alpha;
    ++*(int *)data;
}
static void count_box(cpShape *shape, void *data) { (void)shape, ++*(int *)data; }
CHECK("cpSpacePointQueryNearest, cpSpaceSegmentQueryFirst, cpSpaceSegmentQuery, cpSpaceBBQuery") {
    start();
    cpPointQueryInfo nearest;
    cpSegmentQueryInfo hit;
    int on_line = 0, in_box = 0;
    cpShape *point = cpSpacePointQueryNearest(space, cpv(0, 108), 20, CP_SHAPE_FILTER_ALL, &nearest);
    cpShape *first = cpSpaceSegmentQueryFirst(space, cpv(100, 100), cpv(-100, 100), 0, CP_SHAPE_FILTER_ALL, &hit);
    cpSpaceSegmentQuery(space, cpv(100, 100), cpv(-100, 100), 0, CP_SHAPE_FILTER_ALL, count_shape, &on_line);
    cpSpaceBBQuery(space, cpBBNew(-10, 90, 60, 110), CP_SHAPE_FILTER_ALL, count_box, &in_box);
    return end(point == round_shape && near(nearest.distance, 3) && first == square && near(hit.point.x, 55) && hit.normal.x == 1 && on_line == 2 &&
               in_box == 2);
}
static void count_body(cpBody *body, void *data) { (void)body, ++*(int *)data; }
static void later(cpSpace *in, void *key, void *data) { (void)in, (void)key, *(int *)data += 10; }
CHECK("cpSpaceEachBody, cpSpaceEachShape, cpBodyEachShape, cpSpaceContainsBody, cpSpaceRemoveBody, cpSpaceRemoveShape, cpSpaceAddPostStepCallback") {
    start();
    int bodies = 0, shapes = 0;
    cpSpaceEachBody(space, count_body, &bodies);
    cpSpaceEachShape(space, count_box, &shapes);
    cpBool added = cpSpaceAddPostStepCallback(space, later, ball, &bodies);
    cpBool again = cpSpaceAddPostStepCallback(space, later, ball, &bodies);
    int good = cpSpaceContainsBody(space, ball) && shapes == 3 && added && !again;
    run(0.01);
    return end(good);
}
/* Joins ball and box, lets time pass and measures. */
static double joined(cpConstraint *joint, double seconds, cpBool gravity) {
    if (!gravity) cpSpaceSetGravity(space, cpvzero);
    cpSpaceAddConstraint(space, joint);
    run(seconds);
    double distance = cpvdist(cpBodyGetPosition(ball), cpBodyGetPosition(box));
    cpSpaceRemoveConstraint(space, joint);
    cpConstraintFree(joint);
    return distance;
}
CHECK("cpPinJointNew, cpSpaceAddConstraint, cpSpaceRemoveConstraint, cpConstraintFree") {
    start();
    cpBodySetVelocity(ball, cpv(-40, 30));
    return end(about(joined(cpPinJointNew(ball, box, cpvzero, cpvzero), 1, cpFalse), 50, 0.5));
}
CHECK("cpSlideJointNew") {
    start();
    cpBodySetVelocity(ball, cpv(-60, 0));
    return end(about(joined(cpSlideJointNew(ball, box, cpvzero, cpvzero, 20, 70), 2, cpFalse), 65, 6));
}
CHECK("cpPivotJointNew, cpPivotJointNew2") {
    start();
    /* A pendulum of 50 falls and stays 50 away. */
    cpBodySetType(ball, CP_BODY_TYPE_STATIC);
    double one = joined(cpPivotJointNew(ball, box, cpv(0, 100)), 0.4, cpTrue);
    cpBodySetPosition(box, cpv(50, 100));
    cpBodySetVelocity(box, cpvzero);
    double two = joined(cpPivotJointNew2(ball, box, cpvzero, cpv(-50, 0)), 0.1, cpTrue);
    return end(about(one, 50, 1) && two < 60);
}
CHECK("cpGrooveJointNew") {
    start();
    cpBodySetType(ball, CP_BODY_TYPE_STATIC);
    cpBodySetVelocity(box, cpv(20, 90));
    joined(cpGrooveJointNew(ball, box, cpv(0, 0), cpv(60, 0), cpvzero), 2, cpFalse);
    return end(about(cpBodyGetPosition(box).y, 100, 1) && cpBodyGetPosition(box).x < 61);
}
CHECK("cpDampedSpringNew") {
    start();
    return end(about(joined(cpDampedSpringNew(ball, box, cpvzero, cpvzero, 30, 40, 4), 10, cpFalse), 30, 0.5));
}
CHECK("cpDampedRotarySpringNew, cpRotaryLimitJointNew, cpGearJointNew") {
    start();
    cpBodySetType(ball, CP_BODY_TYPE_STATIC);
    joined(cpDampedRotarySpringNew(ball, box, -1, 900, 200), 8, cpFalse);
    double turned = cpBodyGetAngle(box);
    cpBodySetAngle(box, 0);
    cpBodySetAngularVelocity(box, 3);
    joined(cpRotaryLimitJointNew(ball, box, -0.5, 0.5), 2, cpFalse);
    double limited = cpBodyGetAngle(box);
    cpBodySetType(ball, CP_BODY_TYPE_KINEMATIC);
    cpBodySetAngle(ball, 0), cpBodySetAngle(box, 0);
    cpBodySetAngularVelocity(box, 0), cpBodySetAngularVelocity(ball, 1);
    joined(cpGearJointNew(ball, box, 0, 2), 1, cpFalse);
    return end(about(turned, 1, 0.05) && about(limited, 0.4, 0.15) && about(cpBodyGetAngle(box) * 2, cpBodyGetAngle(ball), 0.1));
}
CHECK("cpSimpleMotorNew, cpRatchetJointNew") {
    start();
    cpBodySetType(ball, CP_BODY_TYPE_STATIC);
    joined(cpSimpleMotorNew(ball, box, 2), 1, cpFalse);
    double speed = cpBodyGetAngularVelocity(box);
    cpBodySetAngularVelocity(box, 0);
    joined(cpRatchetJointNew(ball, box, 0, 0.5), 0.5, cpFalse);
    return end(about(speed < 0 ? -speed : speed, 2, 0.05) && about(cpBodyGetAngularVelocity(box), 0, 0.5));
}
CHECK("cpConstraintSetMaxForce, cpConstraintGetMaxForce, cpConstraintGetBodyA, cpConstraintGetBodyB, cpConstraintGetImpulse") {
    start();
    cpConstraint *joint = cpPinJointNew(ball, box, cpvzero, cpvzero);
    cpConstraintSetMaxForce(joint, 1);
    int good = cpConstraintGetMaxForce(joint) == 1 && cpConstraintGetBodyA(joint) == ball && cpConstraintGetBodyB(joint) == box &&
               cpConstraintGetImpulse(joint) == 0;
    /* It is too weak to hold the ball. */
    cpBodySetVelocity(ball, cpv(-90, 0));
    return end(good && joined(joint, 1, cpFalse) > 100);
}
CHECK("cpv, cpvadd, cpvsub, cpvmult, cpvdot, cpvcross, cpvlength, cpvdist, cpvnormalize, cpvrotate, cpvperp, cpvlerp, cpvtoangle, cpvforangle") {
    cpVect a = cpv(num(3), 4), b = cpv(1, 2);
    return cpvlength(a) == 5 && cpvdot(a, b) == 11 && cpvcross(a, b) == 2 && cpvadd(a, b).x == 4 && cpvsub(a, b).y == 2 && cpvmult(a, 2).y == 8 &&
           near(cpvnormalize(a).x, 0.6) && cpvrotate(a, cpv(0, 1)).x == -4 && cpvperp(a).y == 3 && cpvlerp(a, b, 0.5).x == 2 &&
           near(cpvtoangle(cpvforangle(1)), 1) && near(cpvdist(a, cpvzero), 5);
}
CHECK("cpBBNew, cpBBIntersects, cpBBContainsVect, cpBBMerge, cpBBArea") {
    cpBB a = cpBBNew(0, 0, num(2), 2), b = cpBBNew(1, 1, 3, 3);
    return cpBBIntersects(a, b) && !cpBBIntersects(a, cpBBNew(5, 5, 6, 6)) && cpBBContainsVect(a, cpv(1, 1)) && cpBBArea(cpBBMerge(a, b)) == 9;
}
CHECK("cpSpaceUseSpatialHash, cpSpaceSetIterations, cpSpaceGetIterations, cpSpaceSetDamping, cpSpaceGetDamping") {
    start();
    cpSpaceUseSpatialHash(space, 20, 100);
    cpSpaceSetIterations(space, 30);
    cpSpaceSetDamping(space, 0.5);
    run(5);
    return end(cpSpaceGetIterations(space) == 30 && cpSpaceGetDamping(space) == 0.5 && about(cpBodyGetPosition(box).y, 6, 0.3));
}
