import { lazy } from "react";
import type { RouteObject } from "react-router-dom";
// Initializes i18next before any route (including the error element) renders.
import "./i18n/index.js";
import { AppLayout } from "./components/AppLayout.js";
import { RouteError } from "./components/RouteError.js";
import { NotFoundPage } from "./pages/NotFoundPage.js";

// Every page is a separate chunk (code splitting). The 3D viewer will only be
// reachable from the /explore chunk, so the landing never downloads three.js.
const LandingPage = lazy(() => import("./pages/LandingPage.js"));
const GaragePage = lazy(() => import("./pages/GaragePage.js"));
const VehiclePage = lazy(() => import("./pages/VehiclePage.js"));
const ExplorePage = lazy(() => import("./pages/ExplorePage.js"));
const AboutPage = lazy(() => import("./pages/AboutPage.js"));

export const routes: RouteObject[] = [
  {
    path: "/",
    element: <AppLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <LandingPage /> },
      { path: "garage", element: <GaragePage /> },
      { path: "garage/:vehicleId", element: <VehiclePage /> },
      { path: "explore/:vehicleId", element: <ExplorePage /> },
      { path: "about", element: <AboutPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
