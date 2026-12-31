#include "Eigen/Dense"
#include "Eigen/Sparse"
#include <complex>
#include <sstream>
#include <vector>
using namespace Eigen;

static Matrix3d sample() {
    Matrix3d a;
    a << num(4), 1, 0, 1, 3, 1, 0, 1, 2;
    return a;
}

CHECK("Matrix, operators, transpose, determinant, inverse, trace") {
    Matrix3d a = sample();
    return near(a.determinant(), 18) && (a * a.inverse()).isIdentity(1e-12) && a.trace() == 9 && (a.transpose() - a).norm() == 0 &&
           (2 * a + a)(0, 0) == 12;
}
CHECK("MatrixXd, resize, rows, cols, Zero, Ones, Identity, Constant, Random, setLinSpaced") {
    MatrixXd a = MatrixXd::Ones(2, 3);
    a.conservativeResize(3, 3);
    a.row(2).setConstant(5);
    VectorXd steps = VectorXd::LinSpaced(5, 0, 1);
    return a.rows() == 3 && a.cols() == 3 && a.sum() == 21 && steps(1) == 0.25 && MatrixXd::Identity(3, 3).trace() == 3 && MatrixXd::Zero(2, 2).isZero() &&
           MatrixXd::Random(4, 4).cwiseAbs().maxCoeff() <= 1;
}
CHECK("Vector3d, dot, cross, norm, normalized") {
    Vector3d a(num(1), 2, 2), b(0, 1, 0);
    return a.dot(b) == 2 && a.norm() == 3 && a.cross(b) == Vector3d(-2, 0, 1) && near(a.normalized().x(), 1 / 3.0) && Vector3d::UnitX().x() == 1;
}
CHECK("block, row, col, topRows, head, tail, diagonal, reshaped") {
    MatrixXi a(3, 3);
    a << 1, 2, 3, 4, 5, 6, 7, 8, 9;
    return a.block(1, 1, 2, 2).sum() == 28 && a.row(0).sum() == 6 && a.col(2)(1) == 6 && a.topRows(1).cols() == 3 && a.col(0).tail(2).sum() == 11 &&
           a.col(0).head(1)(0) == 1 && a.diagonal().sum() == 15 && a.reshaped()(1) == 4 && a(indexing::all, indexing::last).sum() == 18;
}
CHECK("array, cwiseProduct, unaryExpr, minCoeff, maxCoeff, mean, colwise, rowwise, select") {
    MatrixXd a(2, 2);
    a << 1, 4, 9, num(16);
    Index row, col;
    double most = a.maxCoeff(&row, &col);
    return a.array().sqrt().sum() == 10 && a.cwiseProduct(a)(1, 0) == 81 && a.unaryExpr([](double x) { return x + 1; }).minCoeff() == 2 && most == 16 &&
           row == 1 && col == 1 && a.mean() == 7.5 && a.colwise().sum()(1) == 20 && a.rowwise().maxCoeff()(0) == 4 && (a.array() > 3).count() == 3 &&
           (a.array() > 3).select(a, 0).sum() == 29;
}
template <class Solver> static bool solves() {
    Vector3d b(1, 2, 3);
    Vector3d x = Solver(sample()).solve(b);
    return (sample() * x - b).norm() < 1e-10;
}
/* Every solver takes seconds to compile, so these stand for their relatives. */
CHECK("PartialPivLU, LLT") { return solves<PartialPivLU<Matrix3d>>() && solves<LLT<Matrix3d>>(); }
CHECK("ColPivHouseholderQR") { return solves<ColPivHouseholderQR<Matrix3d>>(); }
CHECK("SelfAdjointEigenSolver") {
    SelfAdjointEigenSolver<Matrix3d> found(sample());
    Vector3d v = found.eigenvectors().col(0);
    return found.info() == Success && near(found.eigenvalues().sum(), 9) && (sample() * v - found.eigenvalues()(0) * v).norm() < 1e-10;
}
CHECK("EigenSolver") {
    Matrix2d turn;
    turn << 0, -num(1), 1, 0;
    auto values = EigenSolver<Matrix2d>(turn).eigenvalues();
    return near(std::abs(values(0).imag()), 1) && near(values(0).real(), 0);
}
CHECK("JacobiSVD") {
    MatrixXd a(3, 2);
    a << 1, 0, 0, num(2), 0, 0;
    JacobiSVD<MatrixXd, ComputeThinU | ComputeThinV> one(a);
    MatrixXd back = one.matrixU() * one.singularValues().asDiagonal() * one.matrixV().transpose();
    return near(one.singularValues()(0), 2) && near(one.singularValues()(1), 1) && (back - a).norm() < 1e-12;
}
CHECK("Quaterniond, AngleAxisd, Translation3d, Affine3d, slerp") {
    Quaterniond turn(AngleAxisd(num(1.5707963267948966), Vector3d::UnitZ()));
    Affine3d move = Translation3d(1, 0, 0) * turn;
    return (turn * Vector3d::UnitX() - Vector3d::UnitY()).norm() < 1e-12 && (move * Vector3d(1, 0, 0) - Vector3d(1, 1, 0)).norm() < 1e-12 &&
           near(AngleAxisd(Quaterniond::Identity().slerp(0.5, turn)).angle(), 0.7853981633974483) && (move.inverse() * move).isApprox(Affine3d::Identity());
}
CHECK("Map, stride") {
    double numbers[] = {1, 2, 3, 4, 5, num(6)};
    Map<Matrix<double, 2, 3, RowMajor>> view(numbers);
    view(0, 0) = 10;
    return view.row(1).sum() == 15 && numbers[0] == 10 && Map<VectorXd, 0, InnerStride<2>>(numbers, 3).sum() == 18;
}
CHECK("complex and int matrices, cast") {
    Matrix2cd a;
    a << std::complex<double>(0, 1), 0, 0, 1;
    return (a * a)(0, 0).real() == -1 && a.adjoint()(0, 0).imag() == -1 && Matrix2i::Ones().cast<double>().norm() == 2;
}
CHECK("operator<<, IOFormat") {
    std::ostringstream plain, form;
    Matrix2i a;
    a << 1, 20, 3, 4;
    plain << a;
    form << a.format(IOFormat(StreamPrecision, DontAlignCols, ", ", "; ", "", "", "[", "]"));
    return plain.str() == " 1 20\n 3  4" && form.str() == "[1, 20; 3, 4]";
}
CHECK("SparseMatrix, Triplet, SimplicialLDLT, ConjugateGradient") {
    std::vector<Triplet<double>> places;
    const int n = 50;
    for (int i = 0; i < n; i++) {
        places.emplace_back(i, i, 4);
        if (i) places.emplace_back(i, i - 1, -1), places.emplace_back(i - 1, i, -1);
    }
    SparseMatrix<double> a(n, n);
    a.setFromTriplets(places.begin(), places.end());
    VectorXd b = VectorXd::Ones(n);
    SimplicialLDLT<SparseMatrix<double>> one(a);
    ConjugateGradient<SparseMatrix<double>, Lower | Upper> two(a);
    return a.nonZeros() == 3 * n - 2 && (a * one.solve(b) - b).norm() < 1e-10 && (a * two.solve(b) - b).norm() < 1e-8;
}
