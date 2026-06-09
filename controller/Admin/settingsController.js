const { hashedPassword } = require("../../Utils/authServices");
const { uploadFile } = require("../../Utils/s3");
const Company = require("../../model/Company/Company");
const CompanyFiscalYear = require("../../model/Company/CompanyFiscalYear");
const CompanyLocation = require("../../model/Company/CompanyLocation");
const Employee = require("../../model/Employee/Employee");
const userModel = require("../../model/Users/userModals");
const Logger = require("./../../../logger")("settingsController.js");
const addSystemInformation = async (req, res) => {
  const { leaveApprovalLevel, calendarType, currencyPrefix } = req.body;
  const { firmId } = req.params;
  try {
    const isSystemInformationAdded = await Company.findByIdAndUpdate(
      firmId,
      {
        "SystemInformation.LeaveApprovalLevel": leaveApprovalLevel,
        "SystemInformation.CalendarType": calendarType,
        "SystemInformation.CurrencyPrefix": currencyPrefix,
      },
      { new: true }
    );
    if (!isSystemInformationAdded) {
      return res.status(404).json({ error: "Invalid firmId" });
    }
    res.status(201).json({
      message: "Company Updated Successfully",
      data: isSystemInformationAdded,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something Went Wrong" });
  }
};
const getSystemInformation = async (req, res) => {
  const { firmId } = req.params;
  try {
    const systemInformation = await Company.findOne({ _id: firmId });
    if (!systemInformation) {
      return res.status(404).json({ error: "Invalid firmId" });
    }
    res.status(200).json({
      message: "System Information retrieved Successfully",
      data: systemInformation,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something Went Wrong" });
  }
};

const addCompanyInformation = async (req, res) => {
  const { name } = req.body;
  const { firmId } = req.params;
  try {
    const array_of_allowed_files = ["png", "jpeg", "jpg"];
    const file_extension = req.file.originalname.slice(
      ((req.file.originalname.lastIndexOf(".") - 1) >>> 0) + 2
    );
    if (
      !array_of_allowed_files.includes(file_extension) ||
      req.file.size > 5000000
    ) {
      return res
        .status(400)
        .json({ error: "Invalid file or File size exceeds beyond 5MB." });
    } else {
      const imageUrl = await uploadFile(req.file, req.file.originalname);

      const isUpdated = await Company.findByIdAndUpdate(
        firmId,
        {
          name: name,
          logo: imageUrl,
        },
        { new: true }
      );
      if (!isUpdated) {
        return res.status(404).json({ error: "Invalid firmId" });
      }
      res
        .status(201)
        .json({ message: "Company Updated Successfully", data: isUpdated });
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something Went Wrong" });
  }
};

const addCompanyLocation = async (req, res) => {
  const { name, description } = req.body;
  const { firmId } = req.params;
  try {
    let companyLocation = {
      firmId: firmId,
      name: name,
      description: description,
    };
    const isAdded = await CompanyLocation.insertMany(companyLocation);
    if (!isAdded) {
      return res.status(404).json({ error: "Invalid firmId" });
    }
    res
      .status(201)
      .json({ message: "Company Location added Successfully", data: isAdded });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something Went Wrong" });
  }
};
const getCompanyLocations = async (req, res) => {
  const { firmId } = req.params;
  try {
    const companyLocations = await CompanyLocation.find({ firmId: firmId });
    if (!companyLocations) {
      return res.status(404).json({ error: "Invalid firmId" });
    }
    res.status(201).json({
      message: "Company Locations retrieved Successfully",
      data: companyLocations,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something Went Wrong" });
  }
};
const getCompanyLocationByID = async (req, res) => {
  const { firmId, id } = req.params;
  try {
    const companyLocation = await CompanyLocation.findOne({
      firmId: firmId,
      _id: id,
    });
    if (!companyLocation) {
      return res.status(404).json({ error: "Invalid Id" });
    }
    res
      .status(201)
      .json({ message: "Retrieved Successfully", data: companyLocation });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something Went Wrong" });
  }
};

const updateCompanyLocation = async (req, res) => {
  const { name, description } = req.body;
  const { firmId, id } = req.params;
  try {
    let companyLocation = {
      name: name,
      description: description,
    };
    const isUpdated = await CompanyLocation.findByIdAndUpdate(
      { firmId: firmId, _id: id },
      companyLocation,
      { new: true }
    );
    if (!isUpdated) {
      return res.status(404).json({ error: "Invalid id" });
    }
    res.status(200).json({
      message: "Company Location updated Successfully",
      data: isUpdated,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something Went Wrong" });
  }
};
const deleteCompanyLocation = async (req, res) => {
  const { firmId, id } = req.params;
  try {
    const isDeleted = await CompanyLocation.findByIdAndDelete({
      firmId: firmId,
      _id: id,
    });
    if (!isDeleted) {
      return res.status(404).json({ error: "Invalid id" });
    }
    res.status(200).json({ message: "Company Location deleted Successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something Went Wrong" });
  }
};
const addCompanyFiscalYear = async (req, res) => {
  const { startDate, endDate, description } = req.body;
  const { firmId } = req.params;
  let fiscalYearDetail = {
    firmId: firmId,
    startDate: startDate,
    endDate: endDate,
    description: description,
  };
  try {
    const isAdded = await CompanyFiscalYear.create(fiscalYearDetail);
    if (!isAdded) {
      return res.status(400).json({ 
        success: false,
        error: "Failed to add fiscal year" 
      });
    }
    res.status(201).json({
      success: true,
      message: "Company FiscalYear Added Successfully",
      data: isAdded,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ 
      success: false,
      message: "Something Went Wrong",
      error: error.message 
    });
  }
};
const getCompanyFiscalYearDetail = async (req, res) => {
  const { firmId } = req.params;
  try {
    const companyFiscalYearDetails = await CompanyFiscalYear.find({
      firmId: firmId,
    }).sort({ createdAt: -1 });
    
    // Always return success, even if no fiscal years found
    res.status(200).json({
      success: true,
      message: "Retrieved Successfully",
      data: companyFiscalYearDetails || [],
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ 
      success: false,
      message: "Something Went Wrong",
      error: error.message 
    });
  }
};

const getAllUser = async (req, res) => {
  try {
    const users = await userModel
      .find({}, "role email _id")
      .populate({
        path: "role",
        select: "role _id", // Select the role details
      })
      .sort({ email: 1 })
      .lean();

    if (!users) {
      throw new Error("Users Not Found");
    }

    // Map over users and find corresponding employee details
    const userWithEmployeeNames = await Promise.all(
      users.map(async (user, index) => {
        // Fetch employee by email from employeeModel
        const employee = await Employee.Employee.findOne({
          email: user.email,
        }).lean();

        return {
          key: index,
          sn: index + 1,
          _id: user._id,
          email: user.email,
          role: user.role, // Attach role details
          employeeName: employee ? employee.employeeName : null, // Attach employee name if found
        };
      })
    );

    res.status(200).json({ success: true, data: userWithEmployeeNames });
  } catch (error) {
    console.log(error);
    res.status(500).json({ success: false, message: error.message });
  }
};
const updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { password, ...rest } = req.body;

    const user = await userModel.findById(id);
    if (!user) {
      throw new Error("Users Not Found");
    }
    if (password) {
      rest.password = await hashedPassword(password);
    }

    const updatedUser = await userModel.findByIdAndUpdate(id, rest);

    if (!updatedUser) {
      throw new Error("Failed to update user");
    }

    await res
      .status(201)
      .json({ success: true, message: "User Update Sucessfull" });
  } catch (error) {
    console.log(error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;

    const user = await userModel.findById(id);
    if (!user) {
      throw new Error("Users Not Found");
    }

    const employee = await Employee.Employee.findOne({
      email: user.email,
      status: { $in: ["working", "pending"] },
    });

    if (employee) {
      throw new Error(`User is in ${employee.status} status`);
    }

    const updatedUser = await userModel.findByIdAndDelete(id);

    if (!updatedUser) {
      throw new Error("Failed to delete user");
    }

    await res
      .status(201)
      .json({ success: true, message: "User Removed Sucessfull" });
  } catch (error) {
    console.log(error);
    res.status(500).json({ success: false, message: error.message });
  }
};
module.exports = {
  getSystemInformation,
  getAllUser,
  updateUser,
  getCompanyLocations,
  getCompanyFiscalYearDetail,
  getCompanyLocationByID,
  updateCompanyLocation,
  deleteCompanyLocation,
  addSystemInformation,
  addCompanyInformation,
  addCompanyLocation,
  addCompanyFiscalYear,
  deleteUser,
};
